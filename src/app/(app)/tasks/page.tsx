import { endOfDay, startOfDay } from "date-fns";
import { TasksBoard } from "@/components/tasks-board";
import { requireAuth } from "@/lib/auth";
import { parseJsonString } from "@/lib/json";
import { prisma } from "@/lib/prisma";

function toChecklist(value: unknown) {
  if (typeof value === "string") {
    return parseJsonString<string[]>(value, []);
  }

  if (!Array.isArray(value)) {
    return [] as string[];
  }

  return value.map((item) => String(item));
}

export default async function TasksPage() {
  const session = await requireAuth();
  const now = new Date();

  const tasks = await prisma.careTask.findMany({
    where: {
      dueAt: {
        gte: startOfDay(now),
        lte: endOfDay(now),
      },
      marker: {
        revision: {
          plan: {
            organizationId: session.user.orgId,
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
    },
    orderBy: { dueAt: "asc" },
  });

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-emerald-900/20 bg-white p-4">
        <h1 className="text-2xl font-semibold text-emerald-950">Today&apos;s Care Tasks</h1>
        <p className="text-sm text-emerald-900/70">Track completion status and sync updates from the field.</p>
      </div>

      <TasksBoard
        initialTasks={tasks.map((task) => ({
          id: task.id,
          status: task.status,
          dueAt: task.dueAt.toISOString(),
          checklist: toChecklist(task.checklist),
          marker: {
            id: task.marker.id,
            species: task.marker.species,
            status: task.marker.status,
          },
          plan: {
            id: task.marker.revision.plan.id,
            siteName: task.marker.revision.plan.site.name,
          },
          completedAt: task.completedAt?.toISOString() ?? null,
        }))}
      />
    </div>
  );
}
