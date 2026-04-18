import { getApiActor } from "@/lib/api-session";
import { ok, unauthorized } from "@/lib/http";
import { isClientRole } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  const clientRole = isClientRole(actor.role);

  const plans = await prisma.planModel.findMany({
    where: {
      organizationId: actor.orgId,
      ...(clientRole
        ? {
            clientAccesses: {
              some: {
                userId: actor.userId,
              },
            },
            revisions: {
              some: {
                status: "PUBLISHED",
              },
            },
          }
        : {}),
    },
    orderBy: { createdAt: "desc" },
    include: {
      site: true,
      revisions: {
        ...(clientRole
          ? {
              where: {
                status: "PUBLISHED",
              },
            }
          : {}),
        orderBy: { revisionNo: "desc" },
        take: 1,
      },
    },
  });

  return ok({
    plans: plans.map((plan) => ({
      id: plan.id,
      site: plan.site.name,
      units: plan.units,
      createdAt: plan.createdAt,
      latestRevision: plan.revisions[0]
        ? {
            id: plan.revisions[0].id,
            revisionNo: plan.revisions[0].revisionNo,
            status: plan.revisions[0].status,
          }
        : null,
    })),
  });
}
