import path from "node:path";
import { notFound } from "@/lib/http";
import { objectExists, readObject } from "@/lib/storage";

const contentTypeMap: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".avif": "image/avif",
};

export async function GET(_: Request, context: { params: Promise<{ key: string[] }> }) {
  const { key } = await context.params;
  const objectKey = key.join("/");

  const exists = await objectExists(objectKey);
  if (!exists) {
    return notFound("Image not found");
  }

  const bytes = await readObject(objectKey);
  const extension = path.extname(objectKey).toLowerCase();
  const contentType = contentTypeMap[extension] ?? "application/octet-stream";

  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Cache-Control": "public, max-age=3600",
    },
  });
}
