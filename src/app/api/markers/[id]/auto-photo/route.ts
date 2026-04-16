import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { parseJsonString, toJsonString } from "@/lib/json";
import { canEditPlans } from "@/lib/permissions";
import { importPlantCircleImageForMarker } from "@/lib/plantcircle-image";
import { prisma } from "@/lib/prisma";

export async function POST(_: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  if (!canEditPlans(actor.role)) {
    return forbidden("Only admin/designer users can auto-attach marker images");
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

  const autoPhoto = await importPlantCircleImageForMarker({
    species: marker.species,
    organizationId: actor.orgId,
    markerId: marker.id,
  });

  if (!autoPhoto) {
    return badRequest("No matching Plant Circle image found for this marker");
  }

  const currentPhotos = parseJsonString<string[]>(marker.photos, []);
  const nextPhotos = [autoPhoto.imageUrl, ...currentPhotos.filter((photo) => photo !== autoPhoto.imageUrl)].slice(
    0,
    8,
  );

  await prisma.plantMarker.update({
    where: { id },
    data: {
      photos: toJsonString(nextPhotos),
    },
  });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "MARKER_AUTO_IMAGE_ATTACHED",
    resourceType: "PlantMarker",
    resourceId: marker.id,
    metadata: {
      species: marker.species,
      productTitle: autoPhoto.productTitle,
      productUrl: autoPhoto.productUrl,
    },
  });

  return ok({
    attached: true,
    imageUrl: autoPhoto.imageUrl,
    sourceImageUrl: autoPhoto.sourceImageUrl,
    productTitle: autoPhoto.productTitle,
    productUrl: autoPhoto.productUrl,
    photos: nextPhotos,
  });
}
