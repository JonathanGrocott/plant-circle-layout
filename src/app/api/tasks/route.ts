import { endOfDay, startOfDay } from "date-fns";
import { TaskStatus } from "@prisma/client";
import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, ok, unauthorized } from "@/lib/http";
import { parseJsonString, toJsonString } from "@/lib/json";
import { canManageTasks } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { defaultChecklist } from "@/lib/tasks";

const createTaskSchema = z.object({
  markerId: z.string().min(1),
  dueAt: z.coerce.date(),
  checklist: z.array(z.string().trim().min(1).max(180)).min(1).max(12).optional(),
  assigneeId: z.string().optional(),
});

export async function GET(request: Request) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canManageTasks(actor.role)) {
    return forbidden("You do not have permission to view care tasks");
  }

  const url = new URL(request.url);
  const dateParam = url.searchParams.get("date");
  const assignee = url.searchParams.get("assignee");
  const markerId = url.searchParams.get("markerId");
  const planId = url.searchParams.get("planId");
  const statusParam = url.searchParams.get("status");
  const dateWindow = url.searchParams.get("dateWindow") ?? "day";

  if (dateWindow !== "day" && dateWindow !== "all") {
    return badRequest("Invalid dateWindow query parameter");
  }

  const date = dateParam ? new Date(dateParam) : new Date();
  if (Number.isNaN(date.getTime())) {
    return badRequest("Invalid date query parameter");
  }

  let status: TaskStatus | undefined;
  if (statusParam) {
    if (statusParam !== "OPEN" && statusParam !== "DONE" && statusParam !== "SKIPPED") {
      return badRequest("Invalid status query parameter");
    }
    status = statusParam as TaskStatus;
  }

  const tasks = await prisma.careTask.findMany({
    where: {
      ...(dateWindow === "day"
        ? {
            dueAt: {
              gte: startOfDay(date),
              lte: endOfDay(date),
            },
          }
        : {}),
      ...(assignee ? { assigneeId: assignee } : {}),
      ...(status ? { status } : {}),
      marker: {
        ...(markerId ? { id: markerId } : {}),
        revision: {
          plan: {
            organizationId: actor.orgId,
            ...(planId ? { id: planId } : {}),
          },
        },
      },
    },
    include: {
      marker: {
        include: {
          revision: {
            include: {
              plan: {
                include: {
                  site: true,
                },
              },
            },
          },
        },
      },
      assignee: true,
      completedBy: true,
    },
    orderBy: { dueAt: "asc" },
  });

  return ok({
    tasks: tasks.map((task) => ({
      id: task.id,
      status: task.status,
      dueAt: task.dueAt,
      checklist: parseJsonString<string[]>(task.checklist, []),
      proofPhotos: parseJsonString<string[]>(task.proofPhotos, []),
      marker: {
        id: task.marker.id,
        species: task.marker.species,
        status: task.marker.status,
      },
      plan: {
        id: task.marker.revision.plan.id,
        siteName: task.marker.revision.plan.site.name,
      },
      assignee: task.assignee
        ? {
            id: task.assignee.id,
            name: task.assignee.name,
            email: task.assignee.email,
          }
        : null,
      completedBy: task.completedBy
        ? {
            id: task.completedBy.id,
            name: task.completedBy.name,
          }
        : null,
      completedAt: task.completedAt,
    })),
  });
}

export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canManageTasks(actor.role)) {
    return forbidden("You do not have permission to create care tasks");
  }

  const body = await request.json().catch(() => null);
  const parsed = createTaskSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid task payload", parsed.error.flatten());
  }

  const marker = await prisma.plantMarker.findFirst({
    where: {
      id: parsed.data.markerId,
      status: {
        not: "ARCHIVED",
      },
      revision: {
        plan: {
          organizationId: actor.orgId,
        },
      },
    },
  });
  if (!marker) {
    return badRequest("Marker not found or archived");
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

  const checklist = parsed.data.checklist?.map((item) => item.trim()).filter(Boolean) ?? defaultChecklist;
  const task = await prisma.careTask.create({
    data: {
      markerId: marker.id,
      dueAt: parsed.data.dueAt,
      checklist: toJsonString(checklist),
      assigneeId,
      status: "OPEN",
    },
  });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "TASK_CREATED_MANUAL",
    resourceType: "CareTask",
    resourceId: task.id,
    metadata: {
      markerId: marker.id,
      dueAt: task.dueAt.toISOString(),
      checklistItems: checklist.length,
    },
  });

  return ok({
    task: {
      id: task.id,
      markerId: task.markerId,
      dueAt: task.dueAt,
      checklist,
      status: task.status,
    },
  });
}
