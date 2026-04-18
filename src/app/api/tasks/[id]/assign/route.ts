import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { canManageTasks } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  assigneeId: z.string().nullable(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canManageTasks(actor.role)) {
    return forbidden("You do not have permission to assign tasks");
  }

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid task assignment payload", parsed.error.flatten());
  }

  const { id } = await context.params;
  const task = await prisma.careTask.findFirst({
    where: {
      id,
      marker: {
        revision: {
          plan: {
            organizationId: actor.orgId,
          },
        },
      },
    },
  });
  if (!task) {
    return notFound("Task not found");
  }

  let assigneeId: string | null = null;
  if (parsed.data.assigneeId) {
    const assigneeMembership = await prisma.membership.findFirst({
      where: {
        organizationId: actor.orgId,
        userId: parsed.data.assigneeId,
        role: {
          in: ["CARE", "DESIGNER", "ADMIN"],
        },
      },
      select: {
        userId: true,
      },
    });
    if (!assigneeMembership) {
      return badRequest("Assignee must be a care/designer/admin member of this organization");
    }
    assigneeId = assigneeMembership.userId;
  }

  const updated = await prisma.careTask.update({
    where: {
      id: task.id,
    },
    data: {
      assigneeId,
    },
    include: {
      assignee: {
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
    action: "TASK_ASSIGNEE_UPDATED",
    resourceType: "CareTask",
    resourceId: task.id,
    metadata: {
      assigneeId: updated.assigneeId,
    },
  });

  return ok({
    task: {
      id: updated.id,
      assignee: updated.assignee
        ? {
            id: updated.assignee.id,
            name: updated.assignee.name,
            email: updated.assignee.email,
          }
        : null,
    },
  });
}
