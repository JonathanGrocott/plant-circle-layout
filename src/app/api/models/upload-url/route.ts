import { addMinutes } from "date-fns";
import { z } from "zod";
import { getApiActor } from "@/lib/api-session";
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
  if (!fileName.toLowerCase().endsWith(".glb")) {
    return badRequest("Only .glb files are accepted in MVP");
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

  return ok({
    uploadId: upload.id,
    uploadUrl: `/api/uploads/${upload.id}`,
    method: "PUT",
    expiresAt: upload.expiresAt,
    allowedContentType: "model/gltf-binary",
  });
}
