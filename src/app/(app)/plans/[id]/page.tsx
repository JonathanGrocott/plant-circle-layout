import { notFound } from "next/navigation";
import { PlanWorkspace } from "@/components/plan-workspace";
import { requireAuth } from "@/lib/auth";
import type { MarkerDTO, RevisionDTO, Vec3 } from "@/lib/contracts";
import { parseJsonString } from "@/lib/json";
import { canEditPlans, canPublish } from "@/lib/permissions";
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

  const plan = await prisma.planModel.findFirst({
    where: {
      id,
      organizationId: session.user.orgId,
    },
    include: {
      site: true,
      revisions: {
        orderBy: { revisionNo: "desc" },
        include: {
          markers: {
            orderBy: { createdAt: "asc" },
          },
        },
      },
    },
  });

  if (!plan) {
    notFound();
  }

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
        ownerRole: marker.ownerRole,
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
        createdAt: marker.createdAt,
        updatedAt: marker.updatedAt,
      }),
    ),
  }));

  return (
    <div className="space-y-4">
      <div className="plant-header-card rounded-xl p-4">
        <p className="text-xs uppercase tracking-wide text-emerald-900/60">{plan.site?.name ?? "Unassigned Site"}</p>
        <h1 className="text-2xl font-semibold text-emerald-950">Plan Workspace</h1>
        <p className="text-sm text-emerald-900/70">Plan ID: {plan.id}</p>
      </div>

      <PlanWorkspace
        planId={plan.id}
        modelUrl={plan.glbUrl}
        revisions={revisions}
        canEdit={canEditPlans(session.user.role)}
        canPublish={canPublish(session.user.role)}
      />
    </div>
  );
}
