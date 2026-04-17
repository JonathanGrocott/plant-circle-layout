import fs from "node:fs/promises";
import path from "node:path";
import { del, head, put } from "@vercel/blob";

const storageRoot = path.join(process.cwd(), "data", "uploads");
const blobToken = process.env.BLOB_READ_WRITE_TOKEN;
const blobEnabled = Boolean(blobToken);

export async function ensureStorageRoot() {
  await fs.mkdir(storageRoot, { recursive: true });
}

export function objectKeyToPath(objectKey: string) {
  if (objectKey.includes("..")) {
    throw new Error("Invalid object key");
  }
  return path.join(storageRoot, objectKey);
}

export async function writeObject(objectKey: string, data: Buffer) {
  if (blobEnabled && blobToken) {
    await put(objectKey, data, {
      access: "public",
      addRandomSuffix: false,
      allowOverwrite: true,
      token: blobToken,
    });
    return;
  }

  await ensureStorageRoot();
  const target = objectKeyToPath(objectKey);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, data);
}

export async function readObject(objectKey: string) {
  if (blobEnabled && blobToken) {
    const metadata = await head(objectKey, { token: blobToken });
    const response = await fetch(metadata.url, { cache: "no-store" });
    if (!response.ok) {
      throw new Error(`Failed to download blob object (${response.status})`);
    }
    return Buffer.from(await response.arrayBuffer());
  }

  return fs.readFile(objectKeyToPath(objectKey));
}

export async function objectExists(objectKey: string) {
  if (blobEnabled && blobToken) {
    try {
      await head(objectKey, { token: blobToken });
      return true;
    } catch {
      return false;
    }
  }

  try {
    await fs.access(objectKeyToPath(objectKey));
    return true;
  } catch {
    return false;
  }
}

export async function deleteObject(objectKey: string) {
  if (blobEnabled && blobToken) {
    try {
      await del(objectKey, { token: blobToken });
    } catch {
      // Best-effort cleanup for blob storage.
    }
    return;
  }

  try {
    await fs.unlink(objectKeyToPath(objectKey));
  } catch {
    // Best-effort cleanup for local storage.
  }
}

export function getPublicModelUrl(objectKey: string) {
  return `/api/files/${objectKey}`;
}
