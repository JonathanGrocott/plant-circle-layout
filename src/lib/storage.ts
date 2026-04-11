import fs from "node:fs/promises";
import path from "node:path";

const storageRoot = path.join(process.cwd(), "data", "uploads");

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
  await ensureStorageRoot();
  const target = objectKeyToPath(objectKey);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, data);
}

export async function readObject(objectKey: string) {
  return fs.readFile(objectKeyToPath(objectKey));
}

export async function objectExists(objectKey: string) {
  try {
    await fs.access(objectKeyToPath(objectKey));
    return true;
  } catch {
    return false;
  }
}

export async function deleteObject(objectKey: string) {
  try {
    await fs.unlink(objectKeyToPath(objectKey));
  } catch {
    // Best-effort cleanup for local storage.
  }
}

export function getPublicModelUrl(objectKey: string) {
  return `/api/files/${objectKey}`;
}
