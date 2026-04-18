import { AppRole } from "@prisma/client";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, ok, unauthorized } from "@/lib/http";
import { canAdmin } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const createMemberSchema = z.object({
  email: z.string().email().transform((value) => value.trim().toLowerCase()),
  role: z.enum(["CLIENT", "CARE", "DESIGNER", "ADMIN"]).default("CARE"),
});

const updateRoleSchema = z.object({
  membershipId: z.string().min(1),
  role: z.enum(["CLIENT", "CARE", "DESIGNER", "ADMIN"]),
});

export async function GET() {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canAdmin(actor.role)) {
    return forbidden("Only admins can view team members");
  }

  const members = await prisma.membership.findMany({
    where: {
      organizationId: actor.orgId,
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
    orderBy: [{ role: "desc" }, { createdAt: "asc" }],
  });

  return ok({
    members: members.map((member) => ({
      id: member.id,
      role: member.role,
      createdAt: member.createdAt,
      user: member.user,
    })),
  });
}

export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canAdmin(actor.role)) {
    return forbidden("Only admins can add team members");
  }

  const body = await request.json().catch(() => null);
  const parsed = createMemberSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid team member payload", parsed.error.flatten());
  }

  const { email, role } = parsed.data;
  const result = await prisma.$transaction(async (tx) => {
    let user = await tx.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true },
    });

    if (!user) {
      user = await tx.user.create({
        data: {
          email,
          name: email.split("@")[0],
        },
        select: {
          id: true,
          name: true,
          email: true,
        },
      });
    }

    const membership = await tx.membership.upsert({
      where: {
        userId_organizationId: {
          userId: user.id,
          organizationId: actor.orgId,
        },
      },
      update: {
        role,
      },
      create: {
        userId: user.id,
        organizationId: actor.orgId,
        role,
      },
    });

    return { user, membership };
  });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "TEAM_MEMBER_UPSERTED",
    resourceType: "Membership",
    resourceId: result.membership.id,
    metadata: {
      targetEmail: result.user.email,
      role: result.membership.role,
    },
  });

  return ok({
    member: {
      id: result.membership.id,
      role: result.membership.role,
      createdAt: result.membership.createdAt,
      user: result.user,
    },
  });
}

export async function PATCH(request: Request) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canAdmin(actor.role)) {
    return forbidden("Only admins can update roles");
  }

  const body = await request.json().catch(() => null);
  const parsed = updateRoleSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid role update payload", parsed.error.flatten());
  }

  const target = await prisma.membership.findFirst({
    where: {
      id: parsed.data.membershipId,
      organizationId: actor.orgId,
    },
  });
  if (!target) {
    return badRequest("Membership not found");
  }

  if (target.userId === actor.userId && parsed.data.role !== "ADMIN") {
    const adminCount = await prisma.membership.count({
      where: {
        organizationId: actor.orgId,
        role: "ADMIN",
      },
    });
    if (adminCount <= 1) {
      return badRequest("Cannot demote the last admin");
    }
  }

  const updated = await prisma.membership.update({
    where: { id: target.id },
    data: {
      role: parsed.data.role as AppRole,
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
  });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "TEAM_MEMBER_ROLE_UPDATED",
    resourceType: "Membership",
    resourceId: updated.id,
    metadata: {
      targetUserId: updated.userId,
      role: updated.role,
    },
  });

  return ok({
    member: {
      id: updated.id,
      role: updated.role,
      createdAt: updated.createdAt,
      user: updated.user,
    },
  });
}
