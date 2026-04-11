import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { badRequest, conflict, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { canEditPlans } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  basedOnRevisionNo: z.number().int().positive().optional(),
  notes: z.string().max(500).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  if (!canEditPlans(actor.role)) {
    return forbidden("You do not have permission to create revisions");
  }

  const { id: planId } = await context.params;
  const plan = await prisma.planModel.findFirst({
    where: { id: planId, organizationId: actor.orgId },
    include: {
      revisions: {
        orderBy: { revisionNo: "desc" },
        take: 1,
      },
    },
  });

  if (!plan) {
    return notFound("Plan not found");
  }

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid revision request", parsed.error.flatten());
  }

  const latestNo = plan.revisions[0]?.revisionNo ?? 0;
  const basedOn = parsed.data.basedOnRevisionNo ?? latestNo;

  const sourceRevision = await prisma.planRevision.findFirst({
    where: {
      planId,
      revisionNo: basedOn,
    },
    include: {
      markers: true,
    },
  });

  if (!sourceRevision) {
    return notFound("Base revision was not found");
  }

  const nextNo = latestNo + 1;
  if (nextNo <= latestNo) {
    return conflict("Revision number conflict");
  }

  const revision = await prisma.$transaction(async (tx) => {
    const created = await tx.planRevision.create({
      data: {
        planId,
        revisionNo: nextNo,
        basedOnRevisionNo: basedOn,
        status: "DRAFT",
        createdById: actor.userId,
        notes: parsed.data.notes,
      },
    });

    if (sourceRevision.markers.length > 0) {
      await tx.plantMarker.createMany({
        data: sourceRevision.markers.map((marker) => ({
          revisionId: created.id,
          createdById: actor.userId,
          position: marker.position,
          normal: marker.normal,
          species: marker.species,
          potSize: marker.potSize,
          lightNeeds: marker.lightNeeds,
          wateringCadenceDays: marker.wateringCadenceDays,
          ownerRole: marker.ownerRole,
          status: marker.status,
          notes: marker.notes,
          photos: marker.photos,
        })),
      });
    }

    return created;
  });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "REVISION_CREATED",
    resourceType: "PlanRevision",
    resourceId: revision.id,
    metadata: { planId, basedOnRevisionNo: basedOn, revisionNo: revision.revisionNo },
  });

  return ok({ revision });
}
