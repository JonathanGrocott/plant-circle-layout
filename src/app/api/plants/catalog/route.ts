import { z } from "zod";
import { getApiActor } from "@/lib/api-session";
import { badRequest, ok, unauthorized } from "@/lib/http";
import { searchPlantCircleCatalog } from "@/lib/plantcircle-catalog";

const requestSchema = z.object({
  q: z.string().min(2),
  limit: z.coerce.number().int().min(1).max(12).default(6),
});

export async function GET(request: Request) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  const url = new URL(request.url);
  const parsed = requestSchema.safeParse({
    q: url.searchParams.get("q") ?? "",
    limit: url.searchParams.get("limit") ?? "6",
  });

  if (!parsed.success) {
    return badRequest("Invalid catalog query", parsed.error.flatten());
  }

  const items = await searchPlantCircleCatalog(parsed.data.q, parsed.data.limit);

  return ok({
    query: parsed.data.q,
    count: items.length,
    items,
  });
}
