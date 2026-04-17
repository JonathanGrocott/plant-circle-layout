import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { parseModelAndExtractBounds } from "@/lib/glb";
import { badRequest, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { canEditPlans } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";
import { toJsonString } from "@/lib/json";
import { getPublicModelUrl, objectExists, readObject } from "@/lib/storage";

const requestSchema = z.object({
  uploadId: z.string(),
  siteId: z.string().trim().min(1).optional(),
  siteName: z.string().trim().min(2).max(120).optional(),
  siteAddress: z.string().trim().min(2).max(240).optional(),
  units: z.enum(["meters", "feet"]).default("meters"),
  name: z.string().min(1).max(120).default("Untitled Plan"),
}).superRefine((value, context) => {
  const hasSiteId = Boolean(value.siteId);
  const hasSiteName = Boolean(value.siteName);

  if (hasSiteId === hasSiteName) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["siteId"],
      message: "Provide exactly one of siteId or siteName",
    });
  }
});

export async function POST(request: Request) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  if (!canEditPlans(actor.role)) {
    return forbidden("You do not have permission to finalize models");
  }

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid request", parsed.error.flatten());
  }

  const upload = await prisma.uploadSession.findUnique({ where: { id: parsed.data.uploadId } });
  if (!upload || upload.organizationId !== actor.orgId) {
    return notFound("Upload session not found");
  }

  let site = null as null | { id: string; name: string; organizationId: string; address: string | null };
  if (parsed.data.siteId) {
    site = await prisma.site.findFirst({
      where: { id: parsed.data.siteId, organizationId: actor.orgId },
      select: { id: true, name: true, organizationId: true, address: true },
    });
    if (!site) {
      return notFound("Site not found");
    }
  } else if (parsed.data.siteName) {
    const normalizedName = parsed.data.siteName.trim();
    const existing = await prisma.site.findFirst({
      where: {
        organizationId: actor.orgId,
        name: normalizedName,
      },
      select: { id: true, name: true, organizationId: true, address: true },
    });

    if (existing) {
      site = existing;
    } else {
      site = await prisma.site.create({
        data: {
          organizationId: actor.orgId,
          name: normalizedName,
          address: parsed.data.siteAddress || null,
        },
        select: { id: true, name: true, organizationId: true, address: true },
      });
    }
  }

  if (!site) {
    return badRequest("Site information is required");
  }

  const exists = await objectExists(upload.objectKey);
  if (!exists) {
    return badRequest("Uploaded file could not be found in storage");
  }

  if (!upload.consumedAt) {
    await prisma.uploadSession.update({
      where: { id: upload.id },
      data: { consumedAt: new Date() },
    });
  }

  const file = await readObject(upload.objectKey);
  const inspection = parseModelAndExtractBounds(upload.fileName, file);

  const result = await prisma.$transaction(async (tx) => {
    const plan = await tx.planModel.create({
      data: {
        organizationId: actor.orgId,
        siteId: site.id,
        glbObjectKey: upload.objectKey,
        glbUrl: getPublicModelUrl(upload.objectKey),
        units: parsed.data.units,
        bbox: toJsonString(inspection.bbox),
        createdById: actor.userId,
      },
    });

    const revision = await tx.planRevision.create({
      data: {
        planId: plan.id,
        revisionNo: 1,
        status: "DRAFT",
        createdById: actor.userId,
        notes: `Initial revision for ${parsed.data.name}`,
      },
    });

    return { plan, revision };
  });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "MODEL_FINALIZED",
    resourceType: "PlanModel",
    resourceId: result.plan.id,
    metadata: {
      uploadId: upload.id,
      bbox: inspection.bbox,
      bytes: inspection.totalBytes,
      vertexAccessorCount: inspection.vertexAccessorCount,
    },
  });

  return ok({
    planId: result.plan.id,
    revisionId: result.revision.id,
    glbUrl: result.plan.glbUrl,
    bbox: inspection.bbox,
  });
}
