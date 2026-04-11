import { endOfDay, startOfDay } from "date-fns";
import { getApiActor } from "@/lib/api-session";
import { badRequest, ok, unauthorized } from "@/lib/http";
import { parseJsonString } from "@/lib/json";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  const url = new URL(request.url);
  const dateParam = url.searchParams.get("date");
  const assignee = url.searchParams.get("assignee");

  const date = dateParam ? new Date(dateParam) : new Date();
  if (Number.isNaN(date.getTime())) {
    return badRequest("Invalid date query parameter");
  }

  const tasks = await prisma.careTask.findMany({
    where: {
      dueAt: {
        gte: startOfDay(date),
        lte: endOfDay(date),
      },
      ...(assignee ? { assigneeId: assignee } : {}),
      marker: {
        revision: {
          plan: {
            organizationId: actor.orgId,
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
