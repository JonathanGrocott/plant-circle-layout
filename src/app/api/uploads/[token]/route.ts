import { badRequest, notFound, ok } from "@/lib/http";
import { prisma } from "@/lib/prisma";
import { writeObject } from "@/lib/storage";

export async function PUT(request: Request, context: { params: Promise<{ token: string }> }) {
  const { token } = await context.params;

  const upload = await prisma.uploadSession.findUnique({ where: { id: token } });
  if (!upload) {
    return notFound("Upload session not found");
  }

  if (upload.expiresAt < new Date()) {
    return badRequest("Upload session has expired");
  }

  const bytes = Buffer.from(await request.arrayBuffer());
  if (bytes.byteLength < 20) {
    return badRequest("Uploaded file is too small");
  }

  await writeObject(upload.objectKey, bytes);

  await prisma.uploadSession.update({
    where: { id: upload.id },
    data: { consumedAt: new Date() },
  });

  return ok({ uploaded: true, size: bytes.byteLength });
}
