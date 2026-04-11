import { addDays } from "date-fns";
import { z } from "zod";
import { createRawToken, hashToken } from "@/lib/crypto";
import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { canPublish } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  revisionId: z.string().optional(),
  expiresInDays: z.number().int().min(1).max(90).default(14),
  revokeShareId: z.string().optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  if (!canPublish(actor.role)) {
    return forbidden("You do not have permission to publish shares");
  }

  const { id: planId } = await context.params;
  const plan = await prisma.planModel.findFirst({
    where: {
      id: planId,
      organizationId: actor.orgId,
    },
    include: {
      revisions: {
        orderBy: { revisionNo: "desc" },
      },
    },
  });

  if (!plan) {
    return notFound("Plan not found");
  }

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid share request", parsed.error.flatten());
  }

  if (parsed.data.revokeShareId) {
    const revoked = await prisma.proposalShare.updateMany({
      where: {
        id: parsed.data.revokeShareId,
        revision: {
          planId,
        },
      },
      data: {
        revokedAt: new Date(),
      },
    });

    if (revoked.count === 0) {
      return notFound("Share link not found");
    }

    return ok({ revoked: true, shareId: parsed.data.revokeShareId });
  }

  const revision = parsed.data.revisionId
    ? plan.revisions.find((item) => item.id === parsed.data.revisionId)
    : plan.revisions[0];

  if (!revision) {
    return notFound("Revision not found");
  }

  const rawToken = createRawToken(24);
  const tokenHash = hashToken(rawToken);
  const expiresAt = addDays(new Date(), parsed.data.expiresInDays);

  await prisma.$transaction(async (tx) => {
    if (revision.status !== "PUBLISHED") {
      await tx.planRevision.update({
        where: { id: revision.id },
        data: { status: "PUBLISHED" },
      });
    }

    await tx.proposalShare.create({
      data: {
        revisionId: revision.id,
        tokenHash,
        expiresAt,
        createdById: actor.userId,
      },
    });
  });

  return ok({
    shareUrl: `/s/${rawToken}`,
    revisionId: revision.id,
    expiresAt,
  });
}
