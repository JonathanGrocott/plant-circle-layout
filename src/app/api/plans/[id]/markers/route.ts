import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { toJsonString } from "@/lib/json";
import { canEditPlans } from "@/lib/permissions";
import { importPlantCircleImageForMarker } from "@/lib/plantcircle-image";
import { prisma } from "@/lib/prisma";

const createMarkerSchema = z.object({
  revisionId: z.string(),
  position: z.tuple([z.number(), z.number(), z.number()]),
  normal: z.tuple([z.number(), z.number(), z.number()]),
  species: z.string().min(1),
  potSize: z.string().optional(),
  lightNeeds: z.string().optional(),
  wateringCadenceDays: z.number().int().min(1).max(365).optional(),
  ownerRole: z.enum(["ADMIN", "DESIGNER", "CARE"]).default("CARE"),
  notes: z.string().max(800).optional(),
  photos: z.array(z.string()).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  if (!canEditPlans(actor.role)) {
    return forbidden("You do not have permission to create markers");
  }

  const body = await request.json().catch(() => null);
  const parsed = createMarkerSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid marker payload", parsed.error.flatten());
  }

  const { id: planId } = await context.params;
  const revision = await prisma.planRevision.findFirst({
    where: {
      id: parsed.data.revisionId,
      planId,
      plan: { organizationId: actor.orgId },
    },
  });

  if (!revision) {
    return notFound("Revision not found");
  }

  const marker = await prisma.plantMarker.create({
    data: {
      revisionId: parsed.data.revisionId,
      createdById: actor.userId,
      position: toJsonString(parsed.data.position),
      normal: toJsonString(parsed.data.normal),
      species: parsed.data.species,
      potSize: parsed.data.potSize,
      lightNeeds: parsed.data.lightNeeds,
      wateringCadenceDays: parsed.data.wateringCadenceDays,
      ownerRole: parsed.data.ownerRole,
      notes: parsed.data.notes,
      photos: parsed.data.photos ? toJsonString(parsed.data.photos) : null,
    },
  });

  let autoPhoto: Awaited<ReturnType<typeof importPlantCircleImageForMarker>> | null = null;
  if (!parsed.data.photos || parsed.data.photos.length === 0) {
    try {
      autoPhoto = await importPlantCircleImageForMarker({
        species: parsed.data.species,
        organizationId: actor.orgId,
        markerId: marker.id,
      });

      if (autoPhoto) {
        await prisma.plantMarker.update({
          where: { id: marker.id },
          data: {
            photos: toJsonString([autoPhoto.imageUrl]),
          },
        });
      }
    } catch {
      // Best-effort enrichment only; marker creation should never fail if lookup fails.
    }
  }

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "MARKER_CREATED",
    resourceType: "PlantMarker",
    resourceId: marker.id,
    metadata: { planId, revisionId: parsed.data.revisionId },
  });

  return ok({ marker, autoPhoto });
}
