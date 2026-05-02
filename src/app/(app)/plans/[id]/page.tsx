import { notFound } from "next/navigation";
import { PlanWorkspace } from "@/components/plan-workspace";
import { requireAuth } from "@/lib/auth";
import type { MarkerDTO, RevisionDTO, Vec3 } from "@/lib/contracts";
import { parseJsonString } from "@/lib/json";
import { canAdmin, canEditPlans, canManageTasks, canPublish, isClientRole } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

function toVec3(value: unknown): Vec3 {
  if (!Array.isArray(value) || value.length !== 3) {
    return [0, 0, 0];
  }
  return [Number(value[0]) || 0, Number(value[1]) || 0, Number(value[2]) || 0];
}

export default async function PlanPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireAuth();
  const { id } = await params;
  const clientRole = isClientRole(session.user.role);

  const plan = await prisma.planModel.findFirst({
    where: {
      id,
      organizationId: session.user.orgId,
      ...(clientRole
        ? {
            clientAccesses: {
              some: {
                userId: session.user.id,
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
            include: {
              careNotes: {
                orderBy: { createdAt: "desc" },
                take: 20,
                include: {
                  author: {
                    select: {
                      id: true,
                      name: true,
                      email: true,
                    },
                  },
                },
              },
            },
          },
        },
      },
    },
  });

  if (!plan) {
    notFound();
  }

  if (clientRole && plan.revisions.length === 0) {
    notFound();
  }

  const [teamMembers, summary] = await Promise.all([
    canManageTasks(session.user.role)
      ? prisma.membership.findMany({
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
        })
      : Promise.resolve([]),
    (async () => {
      const now = new Date();
      const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
      const endOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
      const latestRevision = plan.revisions[0];
      const markerIds = latestRevision?.markers.map((marker) => marker.id) ?? [];

      const [openCount, overdueCount, completedTodayCount] = await Promise.all([
        prisma.careTask.count({
          where: {
            markerId: {
              in: markerIds,
            },
            status: "OPEN",
          },
        }),
        prisma.careTask.count({
          where: {
            markerId: {
              in: markerIds,
            },
            status: "OPEN",
            dueAt: {
              lt: now,
            },
          },
        }),
        prisma.careTask.count({
          where: {
            markerId: {
              in: markerIds,
            },
            status: "DONE",
            completedAt: {
              gte: startOfToday,
              lte: endOfToday,
            },
          },
        }),
      ]);

      const missingRecentPhotoCount = (latestRevision?.markers ?? []).filter(
        (marker) => parseJsonString<string[]>(marker.photos, []).length === 0,
      ).length;

      return {
        openCount,
        overdueCount,
        completedTodayCount,
        missingRecentPhotoCount,
      };
    })(),
  ]);

  const markerIds = plan.revisions.flatMap((revision) => revision.markers.map((marker) => marker.id));
  const markerTaskRows =
    markerIds.length > 0
      ? await prisma.careTask.findMany({
          where: {
            markerId: { in: markerIds },
          },
          select: {
            markerId: true,
            status: true,
            dueAt: true,
            completedAt: true,
          },
        })
      : [];

  const now = new Date();
  const markerCareMap = new Map<
    string,
    {
      openTaskCount: number;
      overdueTaskCount: number;
      nextDueAt: string | null;
      lastCompletedAt: string | null;
    }
  >();

  for (const markerId of markerIds) {
    markerCareMap.set(markerId, {
      openTaskCount: 0,
      overdueTaskCount: 0,
      nextDueAt: null,
      lastCompletedAt: null,
    });
  }

  for (const task of markerTaskRows) {
    const current = markerCareMap.get(task.markerId);
    if (!current) {
      continue;
    }

    if (task.status === "OPEN") {
      current.openTaskCount += 1;
      if (task.dueAt <= now) {
        current.overdueTaskCount += 1;
      }
      if (!current.nextDueAt || task.dueAt < new Date(current.nextDueAt)) {
        current.nextDueAt = task.dueAt.toISOString();
      }
    }

    if (task.status === "DONE" && task.completedAt) {
      if (!current.lastCompletedAt || task.completedAt > new Date(current.lastCompletedAt)) {
        current.lastCompletedAt = task.completedAt.toISOString();
      }
    }
  }

  const revisions: RevisionDTO[] = plan.revisions.map((revision) => ({
    id: revision.id,
    planId: revision.planId,
    revisionNo: revision.revisionNo,
    basedOnRevisionNo: revision.basedOnRevisionNo,
    status: revision.status,
    createdAt: revision.createdAt,
    notes: revision.notes,
    markers: revision.markers.map(
      (marker): MarkerDTO => ({
        id: marker.id,
        revisionId: marker.revisionId,
        species: marker.species,
        potSize: marker.potSize,
        lightNeeds: marker.lightNeeds,
        wateringCadenceDays: marker.wateringCadenceDays,
        ownerRole: marker.ownerRole === "CLIENT" ? "CARE" : marker.ownerRole,
        status: marker.status,
        notes: marker.notes,
        photos: parseJsonString<string[]>(marker.photos, []),
        position: toVec3(parseJsonString(marker.position, [0, 0, 0])),
        normal: toVec3(parseJsonString(marker.normal, [0, 1, 0])),
        care: markerCareMap.get(marker.id) ?? {
          openTaskCount: 0,
          overdueTaskCount: 0,
          nextDueAt: null,
          lastCompletedAt: null,
        },
        careNotes: marker.careNotes.map((note) => ({
          id: note.id,
          body: note.body,
          photos: parseJsonString<string[]>(note.photos, []),
          createdAt: note.createdAt,
          author: {
            id: note.author.id,
            name: note.author.name,
            email: note.author.email,
          },
        })),
        createdAt: marker.createdAt,
        updatedAt: marker.updatedAt,
      }),
    ),
  }));

  return (
    <div className="space-y-4">
      <div className="plant-header-card rounded-xl p-4">
        <p className="text-xs uppercase tracking-wide text-emerald-900/60">{plan.site?.name ?? "Unassigned Site"}</p>
        <h1 className="text-2xl font-semibold text-emerald-950">Plan Workspace</h1>      </div>

      {canManageTasks(session.user.role) ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <article className="rounded-xl border border-emerald-900/15 bg-white/95 p-3">
            <p className="text-xs uppercase text-emerald-900/60">Open Tasks</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-950">{summary.openCount}</p>
          </article>
          <article className="rounded-xl border border-emerald-900/15 bg-white/95 p-3">
            <p className="text-xs uppercase text-emerald-900/60">Overdue Tasks</p>
            <p className="mt-1 text-2xl font-semibold text-red-700">{summary.overdueCount}</p>
          </article>
          <article className="rounded-xl border border-emerald-900/15 bg-white/95 p-3">
            <p className="text-xs uppercase text-emerald-900/60">Completed Today</p>
            <p className="mt-1 text-2xl font-semibold text-emerald-950">{summary.completedTodayCount}</p>
          </article>
          <article className="rounded-xl border border-emerald-900/15 bg-white/95 p-3">
            <p className="text-xs uppercase text-emerald-900/60">Plants Missing Photo</p>
            <p className="mt-1 text-2xl font-semibold text-amber-700">{summary.missingRecentPhotoCount}</p>
          </article>
        </div>
      ) : null}

      <PlanWorkspace
        planId={plan.id}
        modelUrl={plan.glbUrl}
        revisions={revisions}
        canEdit={canEditPlans(session.user.role)}
        canManageTasks={canManageTasks(session.user.role)}
        canPublish={canPublish(session.user.role)}
        canAdmin={canAdmin(session.user.role)}
        currentUserId={session.user.id}
        assigneeOptions={teamMembers.map((member) => ({
          id: member.user.id,
          label: member.user.name ?? member.user.email ?? "Unnamed User",
          role: member.role,
        }))}
      />
    </div>
  );
}
