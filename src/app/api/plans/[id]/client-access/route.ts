import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { canAdmin } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const payloadSchema = z.object({
  userId: z.string().min(1),
});

export async function GET(_: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canAdmin(actor.role)) {
    return forbidden("Only admins can manage client access");
  }

  const { id: planId } = await context.params;
  const plan = await prisma.planModel.findFirst({
    where: {
      id: planId,
      organizationId: actor.orgId,
    },
    select: {
      id: true,
    },
  });
  if (!plan) {
    return notFound("Plan not found");
  }

  const [clientMemberships, existingAccess] = await Promise.all([
    prisma.membership.findMany({
      where: {
        organizationId: actor.orgId,
        role: "CLIENT",
      },
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: "asc" },
    }),
    prisma.clientPlanAccess.findMany({
      where: {
        planId,
      },
      select: {
        userId: true,
      },
    }),
  ]);

  const accessSet = new Set(existingAccess.map((entry) => entry.userId));
  return ok({
    clients: clientMemberships.map((membership) => ({
      userId: membership.userId,
      name: membership.user.name,
      email: membership.user.email,
      hasAccess: accessSet.has(membership.userId),
    })),
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canAdmin(actor.role)) {
    return forbidden("Only admins can grant client access");
  }

  const body = await request.json().catch(() => null);
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid client access payload", parsed.error.flatten());
  }

  const { id: planId } = await context.params;
  const plan = await prisma.planModel.findFirst({
    where: {
      id: planId,
      organizationId: actor.orgId,
    },
    select: {
      id: true,
    },
  });
  if (!plan) {
    return notFound("Plan not found");
  }

  const membership = await prisma.membership.findFirst({
    where: {
      organizationId: actor.orgId,
      userId: parsed.data.userId,
      role: "CLIENT",
    },
  });
  if (!membership) {
    return badRequest("Target user must be a CLIENT member in this organization");
  }

  const access = await prisma.clientPlanAccess.upsert({
    where: {
      planId_userId: {
        planId,
        userId: membership.userId,
      },
    },
    update: {},
    create: {
      planId,
      userId: membership.userId,
    },
  });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "PLAN_CLIENT_ACCESS_GRANTED",
    resourceType: "PlanModel",
    resourceId: planId,
    metadata: {
      userId: membership.userId,
      accessId: access.id,
    },
  });

  return ok({
    granted: true,
    planId,
    userId: membership.userId,
  });
}

export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canAdmin(actor.role)) {
    return forbidden("Only admins can revoke client access");
  }

  const body = await request.json().catch(() => null);
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid client access payload", parsed.error.flatten());
  }

  const { id: planId } = await context.params;
  const plan = await prisma.planModel.findFirst({
    where: {
      id: planId,
      organizationId: actor.orgId,
    },
    select: {
      id: true,
    },
  });
  if (!plan) {
    return notFound("Plan not found");
  }

  await prisma.clientPlanAccess.deleteMany({
    where: {
      planId,
      userId: parsed.data.userId,
    },
  });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "PLAN_CLIENT_ACCESS_REVOKED",
    resourceType: "PlanModel",
    resourceId: planId,
    metadata: {
      userId: parsed.data.userId,
    },
  });

  return ok({
    revoked: true,
    planId,
    userId: parsed.data.userId,
  });
}
