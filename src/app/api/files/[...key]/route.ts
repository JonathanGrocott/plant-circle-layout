import { hashToken } from "@/lib/crypto";
import { auth } from "@/lib/auth";
import { getModelMimeType } from "@/lib/glb";
import { forbidden, notFound } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { objectExists, readObject } from "@/lib/storage";

export async function GET(request: Request, context: { params: Promise<{ key: string[] }> }) {
  const { key } = await context.params;
  const objectKey = key.join("/");
  const url = new URL(request.url);
  const shareToken = url.searchParams.get("shareToken");

  if (!shareToken) {
    const session = await auth();
    if (!session?.user?.orgId) {
      return forbidden("Authentication required");
    }

    const allowed = await prisma.planModel.findFirst({
      where: {
        organizationId: session.user.orgId,
        glbObjectKey: objectKey,
      },
    });

    if (!allowed) {
      return forbidden("Not allowed to access this model");
    }
  } else {
    const tokenHash = hashToken(shareToken);
    const share = await prisma.proposalShare.findFirst({
      where: {
        tokenHash,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      include: {
        revision: {
          include: {
            plan: true,
          },
        },
      },
    });

    if (!share || share.revision.plan.glbObjectKey !== objectKey) {
      return forbidden("Share token does not permit this model");
    }
  }

  const exists = await objectExists(objectKey);
  if (!exists) {
    return notFound("Model file not found");
  }

  const bytes = await readObject(objectKey);
  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": getModelMimeType(objectKey),
      "Cache-Control": "private, max-age=60",
    },
  });
}
