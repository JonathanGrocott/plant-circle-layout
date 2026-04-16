import { z } from "zod";

const productsResponseSchema = z.object({
  products: z.array(
    z.object({
      id: z.number(),
      title: z.string(),
      handle: z.string(),
      body_html: z.string().nullable().optional(),
      tags: z.union([z.string(), z.array(z.string())]).optional(),
      images: z
        .array(
          z.object({
            src: z.string().optional(),
          }),
        )
        .optional(),
      variants: z
        .array(
          z.object({
            title: z.string().optional(),
            option1: z.string().nullable().optional(),
            option2: z.string().nullable().optional(),
            option3: z.string().nullable().optional(),
          }),
        )
        .optional(),
    }),
  ),
});

export type PlantCatalogSuggestion = {
  id: string;
  title: string;
  species: string;
  productUrl: string;
  imageUrl: string | null;
  tags: string[];
  lightNeeds: string | null;
  wateringGuidance: string | null;
  wateringCadenceDays: number | null;
  humidityNeeds: string | null;
  petSafety: string | null;
  potSizeBaseline: string | null;
  careSummary: string | null;
};

type RawProduct = z.infer<typeof productsResponseSchema>["products"][number];

const cache = new Map<
  string,
  {
    expiresAt: number;
    items: PlantCatalogSuggestion[];
  }
>();

const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_SCAN_PAGES = 8;
const PAGE_SIZE = 50;

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/["'`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function normalizeTags(value: RawProduct["tags"]) {
  if (!value) {
    return [];
  }
  if (Array.isArray(value)) {
    return value.map((entry) => entry.trim()).filter(Boolean);
  }
  return value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function htmlToText(value: string) {
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/p>/gi, "\n")
    .replace(/<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, " ")
    .trim();
}

function extractSection(bodyHtml: string, headingPattern: RegExp) {
  const match = bodyHtml.match(
    new RegExp(`<h[1-6][^>]*>[^<]*${headingPattern.source}[^<]*<\\/h[1-6]>([\\s\\S]*?)(?=<h[1-6]\\b|$)`, "i"),
  );

  if (!match?.[1]) {
    return null;
  }

  const text = htmlToText(match[1]);
  return text.length > 0 ? text : null;
}

function inferCadenceDays(value: string | null) {
  if (!value) {
    return null;
  }

  const rangeMatch = value.match(/every\s+(\d{1,2})\s*[-–to]+\s*(\d{1,2})\s*(?:day|days)/i);
  if (rangeMatch) {
    const min = Number(rangeMatch[1]);
    const max = Number(rangeMatch[2]);
    if (Number.isFinite(min) && Number.isFinite(max) && min > 0 && max >= min) {
      return Math.round((min + max) / 2);
    }
  }

  const exactMatch = value.match(/every\s+(\d{1,2})\s*(?:day|days)/i);
  if (exactMatch) {
    const days = Number(exactMatch[1]);
    return Number.isFinite(days) && days > 0 ? days : null;
  }

  if (/\bweekly\b/i.test(value)) {
    return 7;
  }
  if (/top\s+\d+\s*[-–]?\s*\d*\s*cm of soil feels dry/i.test(value) || /\bwhen .*soil feels dry\b/i.test(value)) {
    return 7;
  }

  return null;
}

function inferLightNeeds(lightText: string | null) {
  if (!lightText) {
    return null;
  }

  if (/bright,\s*indirect/i.test(lightText)) {
    return "Bright indirect light";
  }
  if (/medium light/i.test(lightText)) {
    return "Medium light";
  }
  if (/low light/i.test(lightText)) {
    return "Low light";
  }
  if (/direct sunlight/i.test(lightText) && /avoid/i.test(lightText)) {
    return "Bright indirect light (avoid direct sun)";
  }

  return lightText.slice(0, 120);
}

function extractSentence(source: string, pattern: RegExp) {
  const match = source.match(pattern);
  if (!match?.[0]) {
    return null;
  }
  return match[0].trim();
}

function inferPetSafety(text: string) {
  if (/not pet-safe|not pet safe|toxic|keep out of reach/i.test(text)) {
    return "Not pet-safe";
  }
  if (/pet-safe|pet safe|non-toxic|nontoxic/i.test(text)) {
    return "Pet-safe";
  }
  return null;
}

function inferPotSize(bodyText: string) {
  const match = bodyText.match(/\bP(\d{1,2})\b/);
  if (match?.[1]) {
    return `P${match[1]}`;
  }
  return null;
}

function getImageUrl(product: RawProduct) {
  const candidate = product.images?.[0]?.src;
  if (!candidate) {
    return null;
  }
  if (candidate.startsWith("//")) {
    return `https:${candidate}`;
  }
  return candidate;
}

function scoreProduct(query: string, product: RawProduct) {
  const q = normalize(query);
  const titleNorm = normalize(product.title);
  const tags = normalizeTags(product.tags);
  const tagsNorm = tags.map((tag) => normalize(tag)).join(" ");
  const bodyNorm = normalize(htmlToText(product.body_html ?? ""));

  if (!q) {
    return 0;
  }
  if (titleNorm === q) {
    return 140;
  }
  if (titleNorm.startsWith(q)) {
    return 120;
  }
  if (titleNorm.includes(q)) {
    return 100;
  }
  if (tagsNorm.includes(q)) {
    return 80;
  }
  if (bodyNorm.includes(q)) {
    return 40;
  }

  const tokens = q.split(" ").filter(Boolean);
  const overlap = tokens.filter((token) => titleNorm.includes(token) || tagsNorm.includes(token)).length;
  if (overlap > 0) {
    return overlap * 30;
  }

  return 0;
}

function toSuggestion(product: RawProduct): PlantCatalogSuggestion {
  const tags = normalizeTags(product.tags);
  const bodyHtml = product.body_html ?? "";
  const bodyText = htmlToText(bodyHtml);
  const lightSection = extractSection(bodyHtml, /light|placement/);
  const waterSection = extractSection(bodyHtml, /water|humidity/);
  const humiditySection = extractSection(bodyHtml, /humidity/);
  const fallbackLightSentence = extractSentence(
    bodyText,
    /[^.]*\b(bright|indirect|medium|low)\s+light[^.]*\./i,
  );
  const fallbackWaterSentence = extractSentence(
    bodyText,
    /[^.]*\bwater(?:ing)?\b[^.]*\./i,
  );

  const waterText = waterSection ?? fallbackWaterSentence;
  const cadence = inferCadenceDays(waterText ?? bodyText);
  const lightNeeds = inferLightNeeds(lightSection ?? fallbackLightSentence);
  const wateringGuidance = waterText ? waterText.slice(0, 220) : null;
  const humidityNeeds = humiditySection ? humiditySection.slice(0, 120) : null;
  const petSafety = inferPetSafety(`${bodyText} ${tags.join(" ")}`);
  const potSizeBaseline = inferPotSize(bodyText);

  const careParts = [lightNeeds, wateringGuidance, humidityNeeds, petSafety].filter(Boolean);
  const careSummary = careParts.length > 0 ? careParts.join(" | ").slice(0, 320) : null;

  return {
    id: String(product.id),
    title: product.title,
    species: product.title,
    productUrl: `https://plantcircle.com/products/${product.handle}`,
    imageUrl: getImageUrl(product),
    tags,
    lightNeeds,
    wateringGuidance,
    wateringCadenceDays: cadence,
    humidityNeeds,
    petSafety,
    potSizeBaseline,
    careSummary,
  };
}

async function fetchProductsPage(page: number) {
  const response = await fetch(`https://plantcircle.com/products.json?limit=${PAGE_SIZE}&page=${page}`, {
    headers: {
      accept: "application/json",
      "user-agent": "PlantCircleLayouts/1.0",
    },
    signal: AbortSignal.timeout(9000),
  });

  if (!response.ok) {
    return [];
  }

  const payload = await response.json().catch(() => null);
  const parsed = productsResponseSchema.safeParse(payload);
  if (!parsed.success) {
    return [];
  }

  return parsed.data.products;
}

export async function searchPlantCircleCatalog(query: string, limit = 8) {
  const q = normalize(query);
  if (!q) {
    return [];
  }

  const cached = cache.get(q);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items.slice(0, limit);
  }

  const ranked = [] as Array<{ score: number; product: RawProduct }>;
  const seen = new Set<number>();

  for (let page = 1; page <= MAX_SCAN_PAGES; page += 1) {
    const products = await fetchProductsPage(page);
    if (products.length === 0) {
      break;
    }

    for (const product of products) {
      if (seen.has(product.id)) {
        continue;
      }
      seen.add(product.id);
      const score = scoreProduct(query, product);
      if (score > 0) {
        ranked.push({ score, product });
      }
    }

    if (ranked.length >= limit * 3) {
      break;
    }
  }

  const items = ranked
    .sort((a, b) => b.score - a.score)
    .slice(0, Math.max(limit * 2, limit))
    .map((entry) => toSuggestion(entry.product));

  cache.set(q, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    items,
  });

  return items.slice(0, limit);
}
