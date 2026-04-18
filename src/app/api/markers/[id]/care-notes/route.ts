import { z } from "zod";
import { writeAuditLog } from "@/lib/audit";
import { getApiActor } from "@/lib/api-session";
import { badRequest, forbidden, notFound, ok, unauthorized } from "@/lib/http";
import { parseJsonString, toJsonString } from "@/lib/json";
import { canManageTasks } from "@/lib/permissions";
import { prisma } from "@/lib/prisma";

const createNoteSchema = z.object({
  body: z.string().trim().min(1).max(1200),
  photos: z.array(z.string()).max(8).optional(),
});

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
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
    select: { id: true },
  });
  if (!marker) {
    return notFound("Marker not found");
  }

  const url = new URL(request.url);
  const limitParam = url.searchParams.get("limit");
  const limit = limitParam ? Number(limitParam) : 30;
  if (!Number.isFinite(limit) || limit < 1 || limit > 100) {
    return badRequest("Invalid limit query parameter");
  }

  const notes = await prisma.careNote.findMany({
    where: { markerId: id },
    include: {
      author: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
    orderBy: { createdAt: "desc" },
    take: limit,
  });

  return ok({
    notes: notes.map((note) => ({
      id: note.id,
      body: note.body,
      photos: parseJsonString<string[]>(note.photos, []),
      createdAt: note.createdAt.toISOString(),
      author: note.author,
    })),
  });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const actor = await getApiActor();
  if (!actor) {
    return unauthorized();
  }
  if (!canManageTasks(actor.role)) {
    return forbidden("You do not have permission to log care notes");
  }

  const body = await request.json().catch(() => null);
  const parsed = createNoteSchema.safeParse(body);
  if (!parsed.success) {
    return badRequest("Invalid care note payload", parsed.error.flatten());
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

  const photos = parsed.data.photos?.slice(0, 8) ?? [];
  const note = await prisma.careNote.create({
    data: {
      markerId: marker.id,
      authorId: actor.userId,
      body: parsed.data.body,
      photos: photos.length > 0 ? toJsonString(photos) : null,
    },
    include: {
      author: {
        select: {
          id: true,
          name: true,
          email: true,
        },
      },
    },
  });

  if (photos.length > 0) {
    const currentPhotos = parseJsonString<string[]>(marker.photos, []);
    const mergedPhotos = [...photos, ...currentPhotos.filter((photo) => !photos.includes(photo))].slice(0, 8);
    await prisma.plantMarker.update({
      where: { id: marker.id },
      data: {
        photos: toJsonString(mergedPhotos),
      },
    });
  }

  await writeAuditLog({
    organizationId: actor.orgId,
    actorId: actor.userId,
    action: "CARE_NOTE_CREATED",
    resourceType: "PlantMarker",
    resourceId: marker.id,
    metadata: {
      noteId: note.id,
      photoCount: photos.length,
    },
  });

  return ok({
    note: {
      id: note.id,
      body: note.body,
      photos,
      createdAt: note.createdAt.toISOString(),
      author: note.author,
    },
  });
}
