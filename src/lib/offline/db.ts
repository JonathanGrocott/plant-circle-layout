"use client";

import { DBSchema, openDB } from "idb";

type QueuedMutation = {
  id: string;
  idempotencyKey: string;
  kind: "CREATE_MARKER" | "UPDATE_MARKER" | "COMPLETE_TASK";
  payload: unknown;
  createdAt: number;
};

interface PlantCircleDB extends DBSchema {
  queuedMutations: {
    key: string;
    value: QueuedMutation;
  };
}

const dbPromise = openDB<PlantCircleDB>("plant-circle-offline", 1, {
  upgrade(db) {
    if (!db.objectStoreNames.contains("queuedMutations")) {
      db.createObjectStore("queuedMutations", { keyPath: "id" });
    }
  },
});

export async function addQueuedMutation(mutation: QueuedMutation) {
  const db = await dbPromise;
  await db.put("queuedMutations", mutation);
}

export async function listQueuedMutations() {
  const db = await dbPromise;
  const all = await db.getAll("queuedMutations");
  all.sort((a, b) => a.createdAt - b.createdAt);
  return all;
}

export async function removeQueuedMutation(id: string) {
  const db = await dbPromise;
  await db.delete("queuedMutations", id);
}
