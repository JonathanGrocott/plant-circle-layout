import { prisma } from "@/lib/prisma";
import { toJsonString } from "@/lib/json";

export async function writeAuditLog(input: {
  organizationId: string;
  actorId?: string | null;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: unknown;
}) {
  await prisma.auditLog.create({
    data: {
      organizationId: input.organizationId,
      actorId: input.actorId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      metadata: input.metadata === undefined ? null : toJsonString(input.metadata),
    },
  });
}
