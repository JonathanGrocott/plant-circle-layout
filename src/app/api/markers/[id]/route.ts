import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { toJsonString } from "@/lib/json";
import { canEditPlans } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const patchSchema = z.object({
  species: z.string().min(1).optional(),
  potSize: z.string().optional(),
  lightNeeds: z.string().optional(),
  wateringCadenceDays: z.number().int().min(1).max(365).nullable().optional(),
  ownerRole: z.enum(["ADMIN", "DESIGNER", "CARE"]).optional(),
  status: z.enum(["PROPOSED", "APPROVED", "INSTALLED", "NEEDS_ATTENTION", "ARCHIVED"]).optional(),
  notes: z.string().max(800).optional(),
  photos: z.array(z.string()).optional(),
});

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canEditPlans(actor.role)) {
    return forbidden("You do not have permission to update markers");
  }

  const body = await request.json().catch(() => null);
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid marker payload", parsed.error.flatten());
  }

  const { id } = await context.params;
  const marker = await prisma.plantMarker.findFirst({
    where: {
      id,
      revision: {
        plan: {
          organizationId: actor.orgId,
        },
      },
    },
  });
  if (!marker) {
    return notFound("Marker not found");
  }

  const updated = await prisma.plantMarker.update({
    where: { id },
    data: {
      ...parsed.data,
      photos: parsed.data.photos ? toJsonString(parsed.data.photos) : undefined,
    },
  });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "MARKER_UPDATED",
    resourceType: "PlantMarker",
    resourceId: id,
    metadata: parsed.data,
  });

  return ok({ marker: updated });
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canEditPlans(actor.role)) {
    return forbidden("You do not have permission to delete markers");
  }

  const { id } = await context.params;
  const marker = await prisma.plantMarker.findFirst({
    where: {
      id,
      revision: {
        plan: {
          organizationId: actor.orgId,
        },
      },
    },
  });

  if (!marker) {
    return notFound("Marker not found");
  }

  await prisma.plantMarker.delete({ where: { id } });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "MARKER_DELETED",
    resourceType: "PlantMarker",
    resourceId: id,
  });

  return ok({ deleted: true });
}
