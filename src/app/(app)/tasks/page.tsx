import { endOfDay, startOfDay } from "date-fns";
import { redirect } from "next/navigation";
import { TasksBoard } from "@/components/tasks-board";
import { requireAuth } from "@/lib/auth";
import { parseJsonString } from "@/lib/json";
import { canManageTasks } from "@/lib/permissions";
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
  if (!canManageTasks(session.user.role)) {
    redirect("/app");
  }
  const now = new Date();

  const [tasks, assignees] = await Promise.all([
    prisma.careTask.findMany({
      where: {
        OR: [
          {
            status: "OPEN",
          },
          {
            status: {
              in: ["DONE", "SKIPPED"],
            },
            dueAt: {
              gte: startOfDay(now),
              lte: endOfDay(now),
            },
          },
        ],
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
        assignee: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: { dueAt: "asc" },
    }),
    prisma.membership.findMany({
      where: {
        organizationId: session.user.orgId,
        role: {
          in: ["CARE", "DESIGNER", "ADMIN"],
        },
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
  ]);

  return (
    <div className="space-y-4">
      <div className="plant-header-card rounded-xl p-4">
        <h1 className="text-2xl font-semibold text-emerald-950">Active Care Tasks</h1>
        <p className="text-sm text-emerald-900/70">Open overdue + due-now work, plus today&apos;s completed updates.</p>
      </div>

      <TasksBoard
        canManageTasks={canManageTasks(session.user.role)}
        currentUserId={session.user.id}
        assigneeOptions={assignees.map((member) => ({
          id: member.user.id,
          label: member.user.name ?? member.user.email ?? "Unnamed User",
          role: member.role,
        }))}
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
          assignee: task.assignee
            ? {
                id: task.assignee.id,
                name: task.assignee.name,
                email: task.assignee.email,
              }
            : null,
          completedAt: task.completedAt?.toISOString() ?? null,
          proofPhotos: parseJsonString<string[]>(task.proofPhotos, []),
        }))}
      />
    </div>
  );
}
