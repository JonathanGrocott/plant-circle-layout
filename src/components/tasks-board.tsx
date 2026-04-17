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
  proofPhotos: string[];
};

export function TasksBoard({ initialTasks }: { initialTasks: TaskItem[] }) {
  const router = useRouter();
  const { enqueueMutation, queuedCount, flushQueue } = useOfflineSync();
  const [status, setStatus] = useState("");
  const [proofFiles, setProofFiles] = useState<Record<string, File | null>>({});

  async function completeTask(taskId: string) {
    const proofFile = proofFiles[taskId] ?? null;
    let uploadedProofPhotos: string[] | undefined;

    try {
      if (proofFile) {
        const form = new FormData();
        form.append("file", proofFile);

        const uploadResponse = await fetch(`/api/tasks/${taskId}/proof-photos`, {
          method: "POST",
          body: form,
        });

        if (!uploadResponse.ok) {
          throw new Error("Proof photo upload failed");
        }

        const uploadBody = (await uploadResponse.json()) as { imageUrl?: string };
        uploadedProofPhotos = uploadBody.imageUrl ? [uploadBody.imageUrl] : undefined;
      }

      const response = await fetch(`/api/tasks/${taskId}/complete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(uploadedProofPhotos ? { proofPhotos: uploadedProofPhotos } : {}),
      });

      if (!response.ok) {
        throw new Error("Task completion failed");
      }

      setProofFiles((current) => ({ ...current, [taskId]: null }));
      setStatus("Task completed.");
      router.refresh();
    } catch {
      await enqueueMutation("COMPLETE_TASK", { taskId });
      setStatus(
        proofFile
          ? "Offline: task completion queued (proof photo upload skipped until online)."
          : "Offline: task completion queued.",
      );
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
              <input
                className="max-w-[220px] rounded-md border border-emerald-700/25 bg-white px-2 py-2 text-xs text-emerald-900"
                type="file"
                accept="image/*"
                onChange={(event) =>
                  setProofFiles((current) => ({
                    ...current,
                    [task.id]: event.target.files?.[0] ?? null,
                  }))
                }
              />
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
            {task.proofPhotos.length > 0 ? (
              <div className="mt-3">
                <p className="text-xs text-emerald-900/70">Latest care photo</p>
                {/* eslint-disable-next-line @next/next/no-img-element -- task proof photos are dynamic URLs from local storage route. */}
                <img
                  alt={`${task.marker.species} care proof`}
                  className="mt-1 h-24 w-24 rounded border border-emerald-900/15 object-cover"
                  loading="lazy"
                  src={task.proofPhotos[0]}
                />
              </div>
            ) : null}
          </article>
        ))}
      </div>
    </div>
  );
}
