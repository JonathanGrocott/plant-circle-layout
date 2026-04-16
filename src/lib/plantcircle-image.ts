import path from "node:path";
import { z } from "zod";
import { writeObject } from "@/lib/storage";

const suggestResponseSchema = z.object({
  resources: z.object({
    results: z.object({
      products: z.array(
        z.object({
          title: z.string(),
          url: z.string(),
          image: z.string().nullish(),
          featured_image: z
            .object({
              url: z.string(),
            })
            .nullish(),
        }),
      ),
    }),
  }),
});

type SuggestedProduct = z.infer<typeof suggestResponseSchema>["resources"]["results"]["products"][number];

function normalizeLabel(value: string) {
  return value
    .toLowerCase()
    .replace(/["'`]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function scoreProductMatch(species: string, productTitle: string) {
  const speciesNorm = normalizeLabel(species);
  const titleNorm = normalizeLabel(productTitle);

  if (!speciesNorm || !titleNorm) {
    return 0;
  }

  if (speciesNorm === titleNorm) {
    return 120;
  }

  if (titleNorm.startsWith(speciesNorm)) {
    return 100;
  }

  if (titleNorm.includes(speciesNorm)) {
    return 90;
  }

  const speciesTokens = speciesNorm.split(" ").filter(Boolean);
  const titleTokens = titleNorm.split(" ").filter(Boolean);
  const overlap = speciesTokens.filter((token) => titleTokens.includes(token)).length;

  if (overlap === 0) {
    return 0;
  }

  return Math.round((overlap / Math.max(speciesTokens.length, 1)) * 80);
}

function sanitizeFilename(value: string) {
  return value.replace(/[^a-zA-Z0-9_.-]/g, "_");
}

function extensionFromContentType(contentType: string | null) {
  if (!contentType) {
    return ".jpg";
  }

  if (contentType.includes("png")) {
    return ".png";
  }
  if (contentType.includes("webp")) {
    return ".webp";
  }
  if (contentType.includes("avif")) {
    return ".avif";
  }
  if (contentType.includes("gif")) {
    return ".gif";
  }

  return ".jpg";
}

function toAbsoluteProductUrl(url: string) {
  return url.startsWith("http") ? url : `https://plantcircle.com${url}`;
}

function extractImageUrl(product: SuggestedProduct) {
  const url = product.featured_image?.url ?? product.image ?? null;
  if (!url) {
    return null;
  }
  if (url.startsWith("//")) {
    return `https:${url}`;
  }
  return url;
}

async function fetchSuggestedProducts(species: string) {
  const params = new URLSearchParams({
    q: species,
    "resources[type]": "product",
    "resources[limit]": "8",
    "resources[options][unavailable_products]": "hide",
  });

  const response = await fetch(`https://plantcircle.com/search/suggest.json?${params.toString()}`, {
    headers: {
      accept: "application/json",
      "user-agent": "PlantCircleLayouts/1.0",
    },
    signal: AbortSignal.timeout(7000),
  });

  if (!response.ok) {
    return [];
  }

  const payload = await response.json().catch(() => null);
  const parsed = suggestResponseSchema.safeParse(payload);
  if (!parsed.success) {
    return [];
  }

  return parsed.data.resources.results.products;
}

async function resolveBestProduct(species: string) {
  const products = await fetchSuggestedProducts(species);
  const ranked = products
    .map((product) => ({
      product,
      score: scoreProductMatch(species, product.title),
    }))
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  return ranked[0]?.product ?? null;
}

export type AutoMarkerImageResult = {
  imageUrl: string;
  sourceImageUrl: string;
  productTitle: string;
  productUrl: string;
};

export async function importPlantCircleImageForMarker(input: {
  species: string;
  organizationId: string;
  markerId: string;
}): Promise<AutoMarkerImageResult | null> {
  const product = await resolveBestProduct(input.species);
  if (!product) {
    return null;
  }

  const sourceImageUrl = extractImageUrl(product);
  if (!sourceImageUrl) {
    return null;
  }

  const imageResponse = await fetch(sourceImageUrl, {
    headers: {
      "user-agent": "PlantCircleLayouts/1.0",
    },
    signal: AbortSignal.timeout(7000),
  });

  if (!imageResponse.ok) {
    return null;
  }

  const contentType = imageResponse.headers.get("content-type");
  if (!contentType?.startsWith("image/")) {
    return null;
  }

  const bytes = Buffer.from(await imageResponse.arrayBuffer());
  if (bytes.byteLength < 32 || bytes.byteLength > 8 * 1024 * 1024) {
    return null;
  }

  const extension =
    path.extname(new URL(sourceImageUrl).pathname).toLowerCase() || extensionFromContentType(contentType);
  const safeSpecies = sanitizeFilename(normalizeLabel(input.species) || "plant");
  const objectKey = `plants/${input.organizationId}/${input.markerId}/${Date.now()}-auto-${safeSpecies}${extension}`;

  await writeObject(objectKey, bytes);

  return {
    imageUrl: `/api/images/${objectKey}`,
    sourceImageUrl,
    productTitle: product.title,
    productUrl: toAbsoluteProductUrl(product.url),
  };
}
