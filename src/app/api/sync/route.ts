import { z } from "zod";
import { getApiActor } from "@/lib/api-session";
import { badRequest, ok, unauthorized } from "@/lib/http";
import { applySyncMutation, syncMutationSchema } from "@/lib/sync";

const requestSchema = z.object({
  mutations: z.array(syncMutationSchema).min(1).max(100),
});

export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid sync payload", parsed.error.flatten());
  }

  const results = [] as Array<{ idempotencyKey: string; replay: boolean; mutationId: string }>; 

  for (const mutation of parsed.data.mutations) {
    const applied = await applySyncMutation({
      organizationId: actor.orgId,
      actorId: actor.userId,
      role: actor.role,
      mutation,
    });

    results.push({
      idempotencyKey: mutation.idempotencyKey,
      replay: applied.replay,
      mutationId: applied.id,
    });
  }

  return ok({
    applied: results.length,
    results,
  });
}
