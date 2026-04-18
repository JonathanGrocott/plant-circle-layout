import { addDays, differenceInCalendarDays, startOfDay } from "date-fns";
import { AppRole, Prisma } from "@prisma/client";
import { toJsonString } from "@/lib/json";
import { prisma } from "@/lib/prisma";

export const defaultChecklist = [
  "Inspect soil moisture",
  "Check leaves for pests/damage",
  "Confirm light suitability",
  "Water and clean area",
];

export async function generateRecurringTasksForDate(params: {
  organizationId: string;
  date: Date;
  actorId?: string;
}) {
  const day = startOfDay(params.date);

  const markers = await prisma.plantMarker.findMany({
    where: {
      revision: {
        plan: {
          organizationId: params.organizationId,
        },
        status: "PUBLISHED",
      },
      status: {
        not: "ARCHIVED",
      },
      wateringCadenceDays: {
        not: null,
      },
    },
    include: {
      tasks: {
        orderBy: { dueAt: "desc" },
        take: 1,
      },
    },
  });

  let created = 0;

  for (const marker of markers) {
    const cadence = marker.wateringCadenceDays;
    if (!cadence || cadence < 1) {
      continue;
    }

    const existingToday = await prisma.careTask.findFirst({
      where: {
        markerId: marker.id,
        dueAt: {
          gte: day,
          lt: addDays(day, 1),
        },
      },
    });

    if (existingToday) {
      continue;
    }

    const lastTask = marker.tasks[0];

    // First task for a newly configured marker should be created immediately,
    // so care teams can start the workflow without waiting until tomorrow.
    if (!lastTask) {
      await prisma.careTask.create({
        data: {
          markerId: marker.id,
          dueAt: day,
          checklist: toJsonString(defaultChecklist),
          assigneeId: null,
        },
      });

      created += 1;
      continue;
    }

    if (!isCadenceDue(lastTask.dueAt, day, cadence)) {
      continue;
    }

    await prisma.careTask.create({
      data: {
        markerId: marker.id,
        dueAt: day,
        checklist: toJsonString(defaultChecklist),
        assigneeId: null,
      },
    });

    created += 1;
  }

  return { created, scannedMarkers: markers.length };
}

export function isCadenceDue(referenceDate: Date, targetDate: Date, cadenceDays: number) {
  const daysSince = differenceInCalendarDays(startOfDay(targetDate), startOfDay(referenceDate));
  return daysSince >= cadenceDays;
}

export function taskCompletionPayload(input: {
  completedById: string;
  proofPhotos?: string[];
}): Prisma.CareTaskUpdateInput {
  const payload: Prisma.CareTaskUpdateInput = {
    status: "DONE",
    completedBy: {
      connect: {
        id: input.completedById,
      },
    },
    completedAt: new Date(),
  };

  if (input.proofPhotos) {
    payload.proofPhotos = toJsonString(input.proofPhotos);
  }

  return payload;
}

export function roleCanCompleteTask(role: AppRole) {
  return role === "CARE" || role === "DESIGNER" || role === "ADMIN";
}
