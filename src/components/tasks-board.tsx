"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useOfflineSync } from "@/hooks/useOfflineSync";

type TaskItem = {
  id: string;
  status: "OPEN" | "DONE" | "SKIPPED";
  dueAt: string;
  checklist: string[];
  marker: {
    id: string;
    species: string;
    status: string;
  };
  plan: {
    id: string;
    siteName: string;
  };
  completedAt: string | null;
};

export function TasksBoard({ initialTasks }: { initialTasks: TaskItem[] }) {
  const router = useRouter();
  const { enqueueMutation, queuedCount, flushQueue } = useOfflineSync();
  const [status, setStatus] = useState("");

  async function completeTask(taskId: string) {
    try {
      const response = await fetch(`/api/tasks/${taskId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ proofPhotos: [] }),
      });

      if (!response.ok) {
        throw new Error("Task completion failed");
      }

      setStatus("Task completed.");
      router.refresh();
    } catch {
      await enqueueMutation("COMPLETE_TASK", { taskId, proofPhotos: [] });
      setStatus("Offline: task completion queued.");
    }
  }

  return (
    <div className="space-y-4">
      <div className="plant-surface-card flex flex-wrap items-center gap-3 rounded-xl p-4">
        <button
          className="rounded-md border border-orange-500 px-3 py-2 text-sm font-medium text-orange-700"
          onClick={() => void flushQueue()}
          type="button"
        >
          Sync Queue ({queuedCount})
        </button>
        {status ? <p className="text-sm text-emerald-900/70">{status}</p> : null}
      </div>

      <div className="grid gap-3">
        {initialTasks.map((task) => (
          <article key={task.id} className="rounded-xl border border-emerald-900/20 bg-white/95 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm uppercase text-emerald-800/80">{task.plan.siteName}</p>
                <h3 className="text-lg font-semibold text-emerald-950">{task.marker.species}</h3>
                <p className="text-sm text-emerald-900/70">Due {new Date(task.dueAt).toLocaleString()}</p>
              </div>

              <span className="rounded bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-900">
                {task.status}
              </span>
            </div>

            <ul className="mt-3 list-disc space-y-1 pl-5 text-sm text-emerald-900/80">
              {task.checklist.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <a
                className="rounded-md border border-emerald-700 px-3 py-2 text-sm text-emerald-800"
                href={`/plans/${task.plan.id}?markerId=${encodeURIComponent(task.marker.id)}&taskId=${encodeURIComponent(task.id)}`}
              >
                Open Plant in 3D
              </a>
              {task.status !== "DONE" ? (
                <button
                  className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white"
                  onClick={() => void completeTask(task.id)}
                  type="button"
                >
                  Complete Task
                </button>
              ) : (
                <p className="text-sm text-emerald-800">Completed {task.completedAt ?? ""}</p>
              )}
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
