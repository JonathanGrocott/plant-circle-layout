"use client";

import { DBSchema, openDB } from "idb";

type QueuedMutation = {
  id: string;
  idempotencyKey: string;
  kind: "CREATE_MARKER" | "UPDATE_MARKER" | "COMPLETE_TASK" | "CREATE_TASK" | "CREATE_CARE_NOTE";
  payload: unknown;
  createdAt: number;
};

interface PlantCircleDB extends DBSchema {
  queuedMutations: {
    key: string;
    value: QueuedMutation;
  };
}

let dbPromise: ReturnType<typeof openDB<PlantCircleDB>> | null = null;

function getDbPromise() {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") {
    return null;
  }

  if (!dbPromise) {
    dbPromise = openDB<PlantCircleDB>("plant-circle-offline", 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains("queuedMutations")) {
          db.createObjectStore("queuedMutations", { keyPath: "id" });
        }
      },
    });
  }

  return dbPromise;
}

export async function addQueuedMutation(mutation: QueuedMutation) {
  const dbHandle = getDbPromise();
  if (!dbHandle) {
    return;
  }
  const db = await dbHandle;
  await db.put("queuedMutations", mutation);
}

export async function listQueuedMutations() {
  const dbHandle = getDbPromise();
  if (!dbHandle) {
    return [];
  }
  const db = await dbHandle;
  const all = await db.getAll("queuedMutations");
  all.sort((a, b) => a.createdAt - b.createdAt);
  return all;
}

export async function removeQueuedMutation(id: string) {
  const dbHandle = getDbPromise();
  if (!dbHandle) {
    return;
  }
  const db = await dbHandle;
  await db.delete("queuedMutations", id);
}
