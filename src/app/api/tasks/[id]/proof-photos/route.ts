import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { parseJsonString, toJsonString } from "@/lib/json";
import { prisma } from "@/lib/prisma";
import { writeObject } from "@/lib/storage";
import { roleCanCompleteTask } from "@/lib/tasks";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  if (!roleCanCompleteTask(actor.role)) {
    return forbidden("You do not have permission to upload care proof photos");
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
    include: {
      marker: true,
    },
  });

  if (!task) {
    return notFound("Task not found");
  }

  const form = await request.formData();
  const file = form.get("file");

  if (!(file instanceof File)) {
    return badRequest("Expected image file in form field 'file'");
  }

  if (!file.type.startsWith("image/")) {
    return badRequest("Only image files are accepted");
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.byteLength < 32) {
    return badRequest("Uploaded image is too small");
  }

  if (bytes.byteLength > 8 * 1024 * 1024) {
    return badRequest("Uploaded image exceeds 8MB limit");
  }

  const safeName = file.name.replace(/[^a-zA-Z0-9_.-]/g, "_");
  const objectKey = `care-proof/${actor.orgId}/${task.id}/${Date.now()}-${safeName}`;
  await writeObject(objectKey, bytes);

  const imageUrl = `/api/images/${objectKey}`;
  const currentProofPhotos = parseJsonString<string[]>(task.proofPhotos, []);
  const nextProofPhotos = [imageUrl, ...currentProofPhotos.filter((photo) => photo !== imageUrl)].slice(0, 8);

  const currentMarkerPhotos = parseJsonString<string[]>(task.marker.photos, []);
  const nextMarkerPhotos = [imageUrl, ...currentMarkerPhotos.filter((photo) => photo !== imageUrl)].slice(0, 8);

  await prisma.$transaction([
    prisma.careTask.update({
      where: { id: task.id },
      data: {
        proofPhotos: toJsonString(nextProofPhotos),
      },
    }),
    prisma.plantMarker.update({
      where: { id: task.markerId },
      data: {
        photos: toJsonString(nextMarkerPhotos),
      },
    }),
  ]);

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "TASK_PROOF_PHOTO_UPLOADED",
    resourceType: "CareTask",
    resourceId: task.id,
    metadata: {
      markerId: task.markerId,
      imageUrl,
    },
  });

  return ok({
    uploaded: true,
    imageUrl,
    proofPhotos: nextProofPhotos,
    markerPhotos: nextMarkerPhotos,
  });
}
