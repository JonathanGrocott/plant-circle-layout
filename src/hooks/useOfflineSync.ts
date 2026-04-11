"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { nanoid } from "nanoid";
import { addQueuedMutation, listQueuedMutations, removeQueuedMutation } from "@/lib/offline/db";

type MutationKind = "CREATE_MARKER" | "UPDATE_MARKER" | "COMPLETE_TASK";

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
      const response = await fetch("/api/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mutations: queue.map(({ idempotencyKey, kind, payload }) => ({
            idempotencyKey,
            kind,
            payload,
          })),
        }),
      });

      if (!response.ok) {
        return;
      }

      for (const mutation of queue) {
        await removeQueuedMutation(mutation.id);
      }
      setQueuedCount(0);
    } finally {
      syncingRef.current = false;
    }
  }, []);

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
