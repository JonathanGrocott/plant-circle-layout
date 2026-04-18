"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import type { AppRole } from "@prisma/client";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { fileToPendingPhoto } from "@/lib/offline/photos";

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
  assignee: {
    id: string;
    name: string | null;
    email: string | null;
  } | null;
  completedAt: string | null;
  proofPhotos: string[];
};

type TaskFilter = "ALL_OPEN" | "MY_TASKS" | "UNASSIGNED" | "COMPLETED_TODAY";

export function TasksBoard({
  initialTasks,
  assigneeOptions,
  currentUserId,
  canManageTasks,
}: {
  initialTasks: TaskItem[];
  assigneeOptions: Array<{
    id: string;
    label: string;
    role: AppRole;
  }>;
  currentUserId: string;
  canManageTasks: boolean;
}) {
  const router = useRouter();
  const { enqueueMutation, queuedCount, flushQueue } = useOfflineSync();
  const [status, setStatus] = useState("");
  const [proofFiles, setProofFiles] = useState<Record<string, File | null>>({});
  const [taskFilter, setTaskFilter] = useState<TaskFilter>("ALL_OPEN");
  const [tasks, setTasks] = useState(initialTasks);
  const [assigningTaskId, setAssigningTaskId] = useState<string | null>(null);

  const visibleTasks = useMemo(() => {
    if (taskFilter === "ALL_OPEN") {
      return tasks.filter((task) => task.status === "OPEN");
    }
    if (taskFilter === "MY_TASKS") {
      return tasks.filter((task) => task.status === "OPEN" && task.assignee?.id === currentUserId);
    }
    if (taskFilter === "UNASSIGNED") {
      return tasks.filter((task) => task.status === "OPEN" && !task.assignee);
    }
    return tasks.filter((task) => task.status === "DONE" || task.status === "SKIPPED");
  }, [currentUserId, taskFilter, tasks]);

  async function assignTask(taskId: string, assigneeId: string) {
    if (!canManageTasks) {
      return;
    }

    setAssigningTaskId(taskId);
    setStatus("");
    try {
      const response = await fetch(`/api/tasks/${taskId}/assign`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          assigneeId: assigneeId || null,
        }),
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error ?? "Task assignment failed");
      }

      const payload = (await response.json()) as {
        task: {
          id: string;
          assignee: {
            id: string;
            name: string | null;
            email: string | null;
          } | null;
        };
      };

      setTasks((current) =>
        current.map((task) =>
          task.id === taskId
            ? {
                ...task,
                assignee: payload.task.assignee,
              }
            : task,
        ),
      );
      setStatus("Task assignment updated.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Task assignment failed.");
    } finally {
      setAssigningTaskId(null);
    }
  }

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

      const nowIso = new Date().toISOString();
      setTasks((current) =>
        current.map((task) =>
          task.id === taskId
            ? (() => {
                const uploaded = uploadedProofPhotos ?? [];
                const nextProofPhotos =
                  uploaded.length > 0
                    ? [
                        ...uploaded,
                        ...task.proofPhotos.filter((photo) => !uploaded.includes(photo)),
                      ]
                    : task.proofPhotos;

                return {
                  ...task,
                  status: "DONE" as const,
                  completedAt: nowIso,
                  proofPhotos: nextProofPhotos,
                };
              })()
            : task,
        ),
      );
      setProofFiles((current) => ({ ...current, [taskId]: null }));
      setStatus("Task completed.");
      router.refresh();
    } catch {
      const pendingProofPhotos = proofFile ? [await fileToPendingPhoto(proofFile)] : [];
      await enqueueMutation("COMPLETE_TASK", { taskId, pendingProofPhotos });
      setStatus(proofFile ? "Offline: task completion queued with photo." : "Offline: task completion queued.");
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
        <div className="flex flex-wrap gap-2">
          <button
            className={`rounded-md px-3 py-2 text-sm ${taskFilter === "ALL_OPEN" ? "bg-emerald-700 text-white" : "border border-emerald-700 text-emerald-800"}`}
            onClick={() => setTaskFilter("ALL_OPEN")}
            type="button"
          >
            All Open
          </button>
          <button
            className={`rounded-md px-3 py-2 text-sm ${taskFilter === "MY_TASKS" ? "bg-emerald-700 text-white" : "border border-emerald-700 text-emerald-800"}`}
            onClick={() => setTaskFilter("MY_TASKS")}
            type="button"
          >
            My Tasks
          </button>
          <button
            className={`rounded-md px-3 py-2 text-sm ${taskFilter === "UNASSIGNED" ? "bg-emerald-700 text-white" : "border border-emerald-700 text-emerald-800"}`}
            onClick={() => setTaskFilter("UNASSIGNED")}
            type="button"
          >
            Unassigned
          </button>
          <button
            className={`rounded-md px-3 py-2 text-sm ${taskFilter === "COMPLETED_TODAY" ? "bg-emerald-700 text-white" : "border border-emerald-700 text-emerald-800"}`}
            onClick={() => setTaskFilter("COMPLETED_TODAY")}
            type="button"
          >
            Completed / Skipped
          </button>
        </div>
        {status ? <p className="text-sm text-emerald-900/70">{status}</p> : null}
      </div>

      <div className="grid gap-3">
        {visibleTasks.length === 0 ? (
          <div className="rounded-xl border border-emerald-900/20 bg-white/95 p-4 text-sm text-emerald-900/70">
            No tasks match this filter right now.
          </div>
        ) : null}
        {visibleTasks.map((task) => (
          <article key={task.id} className="rounded-xl border border-emerald-900/20 bg-white/95 p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="text-sm uppercase text-emerald-800/80">{task.plan.siteName}</p>
                <h3 className="text-lg font-semibold text-emerald-950">{task.marker.species}</h3>
                <p className="text-sm text-emerald-900/70">Due {new Date(task.dueAt).toLocaleString()}</p>
                <p className="text-sm text-emerald-900/70">
                  Assignee: {task.assignee ? task.assignee.name ?? task.assignee.email ?? "Assigned" : "Unassigned"}
                </p>
              </div>

              <span className="rounded bg-emerald-100 px-2 py-1 text-xs font-semibold text-emerald-900">{task.status}</span>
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
              {canManageTasks && task.status === "OPEN" ? (
                <select
                  className="rounded-md border border-emerald-700/25 bg-white px-2 py-2 text-xs text-emerald-900"
                  value={task.assignee?.id ?? ""}
                  onChange={(event) => void assignTask(task.id, event.target.value)}
                  disabled={assigningTaskId === task.id}
                >
                  <option value="">Unassigned</option>
                  {assigneeOptions.map((assignee) => (
                    <option key={assignee.id} value={assignee.id}>
                      {assignee.label} ({assignee.role})
                    </option>
                  ))}
                </select>
              ) : null}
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
              {task.status === "OPEN" ? (
                <button
                  className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white"
                  onClick={() => void completeTask(task.id)}
                  type="button"
                >
                  Complete Task
                </button>
              ) : (
                <p className="text-sm text-emerald-800">
                  {task.status === "DONE" ? "Completed" : "Skipped"} {task.completedAt ?? ""}
                </p>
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
