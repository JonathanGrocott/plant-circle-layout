import { handleUpload } from "@vercel/blob/client";
import { z } from "zod";
import { getApiActor } from "@/lib/api-session";
import { getModelMimeType, isSupportedModelFileName } from "@/lib/glb";
import { badRequest, forbidden, ok, unauthorized } from "@/lib/http";
import { canEditPlans } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const tokenPayloadSchema = z.object({
  uploadId: z.string(),
  orgId: z.string(),
});

function parseClientPayload(clientPayload: string | null) {
  const parsed = z
    .string()
    .transform((value) => JSON.parse(value))
    .pipe(z.object({ uploadId: z.string() }))
    .safeParse(clientPayload);

  if (!parsed.success) {
    throw new Error("Invalid upload payload");
  }

  return parsed.data;
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return badRequest("Invalid upload request body");
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request,
      onBeforeGenerateToken: async (pathname, clientPayload) => {
        const actor = await getApiActor();
        if (!actor) {
          throw new Error("Authentication required");
        }

        if (!canEditPlans(actor.role)) {
          throw new Error("You do not have permission to upload models");
        }

        const payload = parseClientPayload(clientPayload);
        const upload = await prisma.uploadSession.findUnique({ where: { id: payload.uploadId } });

        if (!upload || upload.organizationId !== actor.orgId || upload.requestedById !== actor.userId) {
          throw new Error("Upload session not found");
        }

        if (upload.expiresAt < new Date()) {
          throw new Error("Upload session has expired");
        }

        if (!isSupportedModelFileName(upload.fileName)) {
          throw new Error("Only .glb and .gltf files are accepted");
        }

        if (pathname !== upload.objectKey) {
          throw new Error("Upload path mismatch");
        }

        return {
          allowedContentTypes: [getModelMimeType(upload.fileName), "application/octet-stream"],
          addRandomSuffix: false,
          tokenPayload: JSON.stringify({ uploadId: upload.id, orgId: actor.orgId }),
        };
      },
      onUploadCompleted: async ({ tokenPayload }) => {
        const parsed = tokenPayloadSchema.safeParse(
          tokenPayload ? JSON.parse(tokenPayload) : {},
        );
        if (!parsed.success) {
          return;
        }

        await prisma.uploadSession.updateMany({
          where: {
            id: parsed.data.uploadId,
            organizationId: parsed.data.orgId,
            consumedAt: null,
          },
          data: { consumedAt: new Date() },
        });
      },
    });

    return ok(jsonResponse);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Upload token generation failed";

    if (message === "Authentication required") {
      return unauthorized();
    }

    if (message.includes("permission")) {
      return forbidden(message);
    }

    return badRequest(message);
  }
}
