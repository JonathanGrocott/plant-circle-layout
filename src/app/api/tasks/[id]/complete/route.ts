import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { roleCanCompleteTask, taskCompletionPayload } from "@/lib/tasks";
import { prisma } from "@/lib/prisma";

const requestSchema = z.object({
  proofPhotos: z.array(z.string()).optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }

  if (!roleCanCompleteTask(actor.role)) {
    return forbidden("You do not have permission to complete tasks");
  }

  const body = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid completion payload", parsed.error.flatten());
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
  });

  if (!task) {
    return notFound("Task not found");
  }

  const updated = await prisma.careTask.update({
    where: { id },
    data: taskCompletionPayload({
      completedById: actor.userId,
      proofPhotos: parsed.data.proofPhotos,
    }),
  });

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "TASK_COMPLETED",
    resourceType: "CareTask",
    resourceId: id,
    metadata: parsed.data,
  });

  return ok({ task: updated });
}
