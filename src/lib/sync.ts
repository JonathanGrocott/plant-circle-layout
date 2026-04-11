import { AppRole } from "@prisma/client";
import { z } from "zod";
import { toJsonString } from "@/lib/json";
import { canEditPlans } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { taskCompletionPayload } from "@/lib/tasks";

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

export const syncMutationSchema = z.object({
  idempotencyKey: z.string().min(6),
  kind: z.enum(["CREATE_MARKER", "UPDATE_MARKER", "COMPLETE_TASK"]),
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
