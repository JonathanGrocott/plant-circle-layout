import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { parseJsonString } from "@/lib/json";
import { canEditPlans, canManageTasks, canPublish, isClientRole } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { deleteObject } from "@/lib/storage";

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  const clientRole = isClientRole(actor.role);

  const { id } = await context.params;
  const plan = await prisma.planModel.findFirst({
    where: {
      id,
      organizationId: actor.orgId,
      ...(clientRole
        ? {
            clientAccesses: {
              some: {
                userId: actor.userId,
              },
            },
          }
        : {}),
    },
    include: {
      site: true,
      revisions: {
        ...(clientRole
          ? {
              where: {
                status: "PUBLISHED",
              },
              take: 1,
            }
          : {}),
        orderBy: { revisionNo: "desc" },
        include: {
          markers: {
            orderBy: { createdAt: "asc" },
          },
          shares: {
            where: { revokedAt: null },
            orderBy: { createdAt: "desc" },
          },
        },
      },
    },
  });

  if (!plan) {
    return notFound("Plan not found");
  }
  if (clientRole && plan.revisions.length === 0) {
    return notFound("No published revision is available for this plan");
  }

  return ok({
    plan: {
      id: plan.id,
      siteId: plan.siteId,
      siteName: plan.site.name,
      units: plan.units,
      glbUrl: plan.glbUrl,
      bbox: parseJsonString(plan.bbox, { min: [0, 0, 0], max: [0, 0, 0] }),
      createdAt: plan.createdAt,
      revisions: plan.revisions.map((revision) => ({
        ...revision,
        markers: revision.markers.map((marker) => ({
          ...marker,
          position: parseJsonString(marker.position, [0, 0, 0]),
          normal: parseJsonString(marker.normal, [0, 1, 0]),
          photos: parseJsonString(marker.photos, []),
        })),
      })),
    },
    permissions: {
      canEdit: canEditPlans(actor.role),
      canPublish: canPublish(actor.role),
      canManageTasks: canManageTasks(actor.role),
    },
  });
}

function imageUrlToObjectKey(imageUrl: string) {
  if (!imageUrl.startsWith("/api/images/")) {
    return null;
  }
  const withoutPrefix = imageUrl.replace("/api/images/", "");
  const [pathOnly] = withoutPrefix.split("?");
  return pathOnly || null;
}

export async function DELETE(_: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canEditPlans(actor.role)) {
    return forbidden("You do not have permission to delete plans");
  }

  const { id } = await context.params;
  const plan = await prisma.planModel.findFirst({
    where: {
      id,
      organizationId: actor.orgId,
    },
    include: {
      revisions: {
        include: {
          markers: true,
        },
      },
    },
  });

  if (!plan) {
    return notFound("Plan not found");
  }

  const objectsToDelete = new Set<string>();
  objectsToDelete.add(plan.glbObjectKey);

  for (const revision of plan.revisions) {
    for (const marker of revision.markers) {
      const photos = parseJsonString<string[]>(marker.photos, []);
      for (const photoUrl of photos) {
        const objectKey = imageUrlToObjectKey(photoUrl);
        if (objectKey) {
          objectsToDelete.add(objectKey);
        }
      }
    }
  }

  await prisma.planModel.delete({ where: { id: plan.id } });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "PLAN_DELETED",
    resourceType: "PlanModel",
    resourceId: plan.id,
    metadata: {
      deletedObjects: objectsToDelete.size,
      deletedRevisions: plan.revisions.length,
    },
  });

  await Promise.all(Array.from(objectsToDelete).map((objectKey) => deleteObject(objectKey)));

  return ok({ deleted: true, planId: plan.id });
}
