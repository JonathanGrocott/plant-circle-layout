import { addMinutes } from "date-fns";
import { z } from "zod";
import { getApiActor } from "@/lib/api-session";
import { getModelMimeType, isSupportedModelFileName } from "@/lib/glb";
import { badRequest, forbidden, ok, unauthorized } from "@/lib/http";
import { canEditPlans } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  fileName: z.string().min(1),
  contentType: z.string().default("model/gltf-binary"),
});

export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  if (!canEditPlans(actor.role)) {
    return forbidden("You do not have permission to upload models");
  }

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid upload request", parsed.error.flatten());
  }

  const fileName = parsed.data.fileName.trim();
  if (!isSupportedModelFileName(fileName)) {
    return badRequest("Only .glb and .gltf files are accepted");
  }

  const objectKey = `${actor.orgId}/${Date.now()}-${fileName.replace(/[^a-zA-Z0-9_.-]/g, "_")}`;
  const upload = await prisma.uploadSession.create({
    data: {
      organizationId: actor.orgId,
      requestedById: actor.userId,
      objectKey,
      fileName,
      contentType: parsed.data.contentType,
      expiresAt: addMinutes(new Date(), 20),
    },
  });

  const allowedContentType = getModelMimeType(fileName);
  const useBlobClientUpload = Boolean(process.env.BLOB_READ_WRITE_TOKEN);

  return ok({
    uploadId: upload.id,
    uploadUrl: useBlobClientUpload ? "/api/uploads/client" : `/api/uploads/${upload.id}`,
    uploadPathname: useBlobClientUpload ? upload.objectKey : undefined,
    uploadProvider: useBlobClientUpload ? "blob-client" : "local",
    method: "PUT",
    expiresAt: upload.expiresAt,
    allowedContentType,
  });
}
