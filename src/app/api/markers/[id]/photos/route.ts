import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { parseJsonString, toJsonString } from "@/lib/json";
import { canEditPlans, canManageTasks } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { writeObject } from "@/lib/storage";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  if (!canEditPlans(actor.role) && !canManageTasks(actor.role)) {
    return forbidden("Only care/design/admin users can upload marker images");
  }

  const { id } = await context.params;
  const marker = await prisma.plantMarker.findFirst({
    where: {
      id,
      revision: {
        plan: {
          organizationId: actor.orgId,
        },
      },
    },
  });

  if (!marker) {
    return notFound("Marker not found");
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
  const objectKey = `plants/${actor.orgId}/${id}/${Date.now()}-${safeName}`;
  await writeObject(objectKey, bytes);

  const imageUrl = `/api/images/${objectKey}`;
  const currentPhotos = parseJsonString<string[]>(marker.photos, []);
  const nextPhotos = [imageUrl, ...currentPhotos.filter((photo) => photo !== imageUrl)].slice(0, 8);

  await prisma.plantMarker.update({
    where: { id },
    data: {
      photos: toJsonString(nextPhotos),
    },
  });

  return ok({
    uploaded: true,
    imageUrl,
    photos: nextPhotos,
  });
}
