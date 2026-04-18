"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { addQueuedMutation, listQueuedMutations, removeQueuedMutation } from "@/lib/offline/db";
import { pendingPhotoToFile, type PendingPhotoUpload } from "@/lib/offline/photos";

type MutationKind = "CREATE_MARKER" | "UPDATE_MARKER" | "COMPLETE_TASK" | "CREATE_TASK" | "CREATE_CARE_NOTE";

type QueuedMutation = {
  id: string;
  idempotencyKey: string;
  kind: MutationKind;
  payload: unknown;
  createdAt: number;
};

type SyncMutation = {
  idempotencyKey: string;
  kind: MutationKind;
  payload: unknown;
};

export function useOfflineSync() {
  const [queuedCount, setQueuedCount] = useState(0);
  const syncingRef = useRef(false);

  const refreshCount = useCallback(async () => {
    const queue = await listQueuedMutations();
    setQueuedCount(queue.length);
  }, []);

  const flushQueue = useCallback(async () => {
    if (syncingRef.current) {
      return;
    }

    const queue = await listQueuedMutations();
    if (queue.length === 0) {
      setQueuedCount(0);
      return;
    }

    syncingRef.current = true;
    try {
      const prepared = [] as Array<{ source: QueuedMutation; mutation: SyncMutation }>;
      for (const queued of queue as QueuedMutation[]) {
        try {
          const mutation = await prepareMutationForSync(queued);
          if (!mutation) {
            continue;
          }
          prepared.push({ source: queued, mutation });
        } catch {
          // Keep this mutation in the queue; we will retry on next sync.
        }
      }

      if (prepared.length === 0) {
        await refreshCount();
        return;
      }

      const response = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mutations: prepared.map((item) => item.mutation),
        }),
      });

      if (!response.ok) {
        return;
      }

      for (const { source } of prepared) {
        await removeQueuedMutation(source.id);
      }
      await refreshCount();
    } finally {
      syncingRef.current = false;
    }
  }, [refreshCount]);

  const enqueueMutation = useCallback(
    async (kind: MutationKind, payload: unknown) => {
      const id = nanoid();
      await addQueuedMutation({
        id,
        idempotencyKey: nanoid(),
        kind,
        payload,
        createdAt: Date.now(),
      });

      await refreshCount();
    },
    [refreshCount],
  );

  useEffect(() => {
    void refreshCount();
  }, [refreshCount]);

  useEffect(() => {
    const onOnline = () => {
      void flushQueue();
    };

    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [flushQueue]);

  return {
    queuedCount,
    enqueueMutation,
    flushQueue,
  };
}

async function prepareMutationForSync(mutation: QueuedMutation): Promise<SyncMutation | null> {
  if (mutation.kind === "COMPLETE_TASK") {
    const payload = mutation.payload as {
      taskId: string;
      proofPhotos?: string[];
      pendingProofPhotos?: PendingPhotoUpload[];
    };
    if (!payload?.taskId) {
      return null;
    }

    const uploaded = await uploadTaskProofPhotos(payload.taskId, payload.pendingProofPhotos ?? []);
    return {
      idempotencyKey: mutation.idempotencyKey,
      kind: mutation.kind,
      payload: {
        taskId: payload.taskId,
        proofPhotos: [...(payload.proofPhotos ?? []), ...uploaded],
      },
    };
  }

  if (mutation.kind === "CREATE_CARE_NOTE") {
    const payload = mutation.payload as {
      markerId: string;
      body: string;
      photos?: string[];
      pendingPhotos?: PendingPhotoUpload[];
    };
    if (!payload?.markerId || !payload?.body) {
      return null;
    }

    const uploaded = await uploadMarkerPhotos(payload.markerId, payload.pendingPhotos ?? []);
    return {
      idempotencyKey: mutation.idempotencyKey,
      kind: mutation.kind,
      payload: {
        markerId: payload.markerId,
        body: payload.body,
        photos: [...(payload.photos ?? []), ...uploaded],
      },
    };
  }

  return {
    idempotencyKey: mutation.idempotencyKey,
    kind: mutation.kind,
    payload: mutation.payload,
  };
}

async function uploadTaskProofPhotos(taskId: string, pendingPhotos: PendingPhotoUpload[]) {
  const urls = [] as string[];
  for (const pending of pendingPhotos) {
    const file = pendingPhotoToFile(pending);
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(`/api/tasks/${taskId}/proof-photos`, {
      method: "POST",
      body: form,
    });
    if (!response.ok) {
      throw new Error("proof-upload-failed");
    }
    const body = (await response.json()) as { imageUrl?: string };
    if (body.imageUrl) {
      urls.push(body.imageUrl);
    }
  }
  return urls;
}

async function uploadMarkerPhotos(markerId: string, pendingPhotos: PendingPhotoUpload[]) {
  const urls = [] as string[];
  for (const pending of pendingPhotos) {
    const file = pendingPhotoToFile(pending);
    const form = new FormData();
    form.append("file", file);
    const response = await fetch(`/api/markers/${markerId}/photos`, {
      method: "POST",
      body: form,
    });
    if (!response.ok) {
      throw new Error("marker-photo-upload-failed");
    }
    const body = (await response.json()) as { imageUrl?: string };
    if (body.imageUrl) {
      urls.push(body.imageUrl);
    }
  }
  return urls;
}
