import { AppRole } from "@prisma/client";
import { z } from "zod";
import { parseJsonString, toJsonString } from "@/lib/json";
import { canEditPlans, canManageTasks } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { defaultChecklist, taskCompletionPayload } from "@/lib/tasks";

const createMarkerSchema = z.object({
  revisionId: z.string(),
  position: z.tuple([z.number(), z.number(), z.number()]),
  normal: z.tuple([z.number(), z.number(), z.number()]),
  species: z.string().min(1),
  potSize: z.string().optional(),
  lightNeeds: z.string().optional(),
  wateringCadenceDays: z.number().int().optional(),
  ownerRole: z.enum(["ADMIN", "DESIGNER", "CARE"]).default("CARE"),
  notes: z.string().optional(),
});

const updateMarkerSchema = z.object({
  markerId: z.string(),
  species: z.string().optional(),
  potSize: z.string().optional(),
  lightNeeds: z.string().optional(),
  wateringCadenceDays: z.number().int().nullable().optional(),
  notes: z.string().optional(),
  status: z.enum(["PROPOSED", "APPROVED", "INSTALLED", "NEEDS_ATTENTION", "ARCHIVED"]).optional(),
});

const completeTaskSchema = z.object({
  taskId: z.string(),
  proofPhotos: z.array(z.string()).optional(),
});

const createTaskSchema = z.object({
  markerId: z.string(),
  dueAt: z.coerce.date(),
  checklist: z.array(z.string().trim().min(1).max(180)).min(1).max(12).optional(),
  assigneeId: z.string().nullable().optional(),
});

const createCareNoteSchema = z.object({
  markerId: z.string(),
  body: z.string().trim().min(1).max(1200),
  photos: z.array(z.string()).max(8).optional(),
});

export const syncMutationSchema = z.object({
  idempotencyKey: z.string().min(6),
  kind: z.enum(["CREATE_MARKER", "UPDATE_MARKER", "COMPLETE_TASK", "CREATE_TASK", "CREATE_CARE_NOTE"]),
  payload: z.unknown(),
});

export type SyncMutationInput = z.infer<typeof syncMutationSchema>;

export async function applySyncMutation(input: {
  organizationId: string;
  actorId: string;
  role: AppRole;
  mutation: SyncMutationInput;
}) {
  const existing = await prisma.syncMutation.findUnique({
    where: {
      organizationId_idempotencyKey: {
        organizationId: input.organizationId,
        idempotencyKey: input.mutation.idempotencyKey,
      },
    },
  });

  if (existing) {
    return { replay: true, id: existing.id };
  }

  return prisma.$transaction(async (tx) => {
    if (input.mutation.kind === "CREATE_MARKER") {
      if (!canEditPlans(input.role)) {
        throw new Error("Role not allowed to create markers");
      }

      const parsed = createMarkerSchema.parse(input.mutation.payload);
      await tx.plantMarker.create({
        data: {
          revisionId: parsed.revisionId,
          createdById: input.actorId,
          position: toJsonString(parsed.position),
          normal: toJsonString(parsed.normal),
          species: parsed.species,
          potSize: parsed.potSize,
          lightNeeds: parsed.lightNeeds,
          wateringCadenceDays: parsed.wateringCadenceDays,
          ownerRole: parsed.ownerRole,
          notes: parsed.notes,
        },
      });
    }

    if (input.mutation.kind === "UPDATE_MARKER") {
      if (!canEditPlans(input.role)) {
        throw new Error("Role not allowed to update markers");
      }

      const parsed = updateMarkerSchema.parse(input.mutation.payload);
      await tx.plantMarker.update({
        where: { id: parsed.markerId },
        data: {
          species: parsed.species,
          potSize: parsed.potSize,
          lightNeeds: parsed.lightNeeds,
          wateringCadenceDays: parsed.wateringCadenceDays,
          notes: parsed.notes,
          status: parsed.status,
        },
      });
    }

    if (input.mutation.kind === "COMPLETE_TASK") {
      const parsed = completeTaskSchema.parse(input.mutation.payload);
      await tx.careTask.update({
        where: { id: parsed.taskId },
        data: taskCompletionPayload({
          completedById: input.actorId,
          proofPhotos: parsed.proofPhotos,
        }),
      });
    }

    if (input.mutation.kind === "CREATE_TASK") {
      if (!canManageTasks(input.role)) {
        throw new Error("Role not allowed to create tasks");
      }

      const parsed = createTaskSchema.parse(input.mutation.payload);
      const marker = await tx.plantMarker.findFirst({
        where: {
          id: parsed.markerId,
          status: {
            not: "ARCHIVED",
          },
          revision: {
            plan: {
              organizationId: input.organizationId,
            },
          },
        },
      });
      if (!marker) {
        throw new Error("Marker not found or archived");
      }

      const checklist = parsed.checklist?.map((item) => item.trim()).filter(Boolean) ?? defaultChecklist;
      let assigneeId: string | null = null;
      if (parsed.assigneeId) {
        const assigneeMembership = await tx.membership.findFirst({
          where: {
            organizationId: input.organizationId,
            userId: parsed.assigneeId,
            role: {
              in: ["CARE", "DESIGNER", "ADMIN"],
            },
          },
          select: {
            userId: true,
          },
        });
        if (!assigneeMembership) {
          throw new Error("Assignee not found in organization");
        }
        assigneeId = assigneeMembership.userId;
      }
      await tx.careTask.create({
        data: {
          markerId: marker.id,
          dueAt: parsed.dueAt,
          checklist: toJsonString(checklist),
          assigneeId,
          status: "OPEN",
        },
      });
    }

    if (input.mutation.kind === "CREATE_CARE_NOTE") {
      if (!canManageTasks(input.role)) {
        throw new Error("Role not allowed to create care notes");
      }

      const parsed = createCareNoteSchema.parse(input.mutation.payload);
      const marker = await tx.plantMarker.findFirst({
        where: {
          id: parsed.markerId,
          revision: {
            plan: {
              organizationId: input.organizationId,
            },
          },
        },
      });
      if (!marker) {
        throw new Error("Marker not found");
      }

      const photos = parsed.photos?.slice(0, 8) ?? [];
      await tx.careNote.create({
        data: {
          markerId: marker.id,
          authorId: input.actorId,
          body: parsed.body,
          photos: photos.length > 0 ? toJsonString(photos) : null,
        },
      });

      if (photos.length > 0) {
        const currentPhotos = parseJsonString<string[]>(marker.photos, []);
        const mergedPhotos = [...photos, ...currentPhotos.filter((photo) => !photos.includes(photo))].slice(0, 8);
        await tx.plantMarker.update({
          where: { id: marker.id },
          data: {
            photos: toJsonString(mergedPhotos),
          },
        });
      }
    }

    const saved = await tx.syncMutation.create({
      data: {
        organizationId: input.organizationId,
        actorId: input.actorId,
        idempotencyKey: input.mutation.idempotencyKey,
        kind: input.mutation.kind,
        payload: toJsonString(input.mutation.payload),
        appliedAt: new Date(),
      },
    });

    return { replay: false, id: saved.id };
  });
}
