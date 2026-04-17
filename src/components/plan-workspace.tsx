"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import { PlanViewer } from "@/components/plan-viewer";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { plantCatalog } from "@/lib/plant-catalog";
import type { RevisionDTO, Vec3 } from "@/lib/contracts";

type PlanWorkspaceProps = {
  planId: string;
  modelUrl: string;
  revisions: RevisionDTO[];
  canEdit: boolean;
  canPublish: boolean;
};

type MarkerTask = {
  id: string;
  status: "OPEN" | "DONE" | "SKIPPED";
  dueAt: string;
  checklist: string[];
  completedAt: string | null;
  proofPhotos: string[];
};

type CatalogSuggestion = {
  id: string;
  title: string;
  species: string;
  productUrl: string;
  imageUrl: string | null;
  lightNeeds: string | null;
  wateringGuidance: string | null;
  wateringCadenceDays: number | null;
  humidityNeeds: string | null;
  petSafety: string | null;
  potSizeBaseline: string | null;
  careSummary: string | null;
};

const markerStates = ["PROPOSED", "APPROVED", "INSTALLED", "NEEDS_ATTENTION", "ARCHIVED"] as const;

function formatDateTime(value: string | null) {
  if (!value) {
    return "Not yet";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}

export function PlanWorkspace({ planId, modelUrl, revisions, canEdit, canPublish }: PlanWorkspaceProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { enqueueMutation, flushQueue, queuedCount } = useOfflineSync();

  const requestedMarkerId = searchParams.get("markerId");
  const requestedTaskId = searchParams.get("taskId");

  const [selectedRevisionId, setSelectedRevisionId] = useState(revisions[0]?.id ?? "");
  const [species, setSpecies] = useState("");
  const [newPotSize, setNewPotSize] = useState("");
  const [newLightNeeds, setNewLightNeeds] = useState("");
  const [newCadenceDays, setNewCadenceDays] = useState("");
  const [notes, setNotes] = useState("");
  const [placeMode, setPlaceMode] = useState(false);
  const [showGrid, setShowGrid] = useState(true);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [shareUrl, setShareUrl] = useState<string>("");
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [catalogSuggestions, setCatalogSuggestions] = useState<CatalogSuggestion[]>([]);

  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [editSpecies, setEditSpecies] = useState("");
  const [editPotSize, setEditPotSize] = useState("");
  const [editLightNeeds, setEditLightNeeds] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editCadenceDays, setEditCadenceDays] = useState("");
  const [editStatus, setEditStatus] = useState<(typeof markerStates)[number]>("PROPOSED");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [savingMarker, setSavingMarker] = useState(false);
  const [savingRevision, setSavingRevision] = useState(false);
  const [autoImageLoading, setAutoImageLoading] = useState(false);
  const [markerTasks, setMarkerTasks] = useState<MarkerTask[]>([]);
  const [loadingMarkerTasks, setLoadingMarkerTasks] = useState(false);
  const [completingTaskId, setCompletingTaskId] = useState<string | null>(null);
  const [taskProofFiles, setTaskProofFiles] = useState<Record<string, File | null>>({});
  const [revisionNotesDraft, setRevisionNotesDraft] = useState("");

  const selectedRevision = useMemo(
    () => revisions.find((revision) => revision.id === selectedRevisionId) ?? revisions[0],
    [revisions, selectedRevisionId],
  );

  const selectedMarker = useMemo(
    () => selectedRevision?.markers.find((marker) => marker.id === selectedMarkerId) ?? null,
    [selectedRevision, selectedMarkerId],
  );

  useEffect(() => {
    setRevisionNotesDraft(selectedRevision?.notes ?? "");
  }, [selectedRevision?.id, selectedRevision?.notes]);

  useEffect(() => {
    if (!requestedMarkerId) {
      return;
    }

    const revisionWithMarker = revisions.find((revision) =>
      revision.markers.some((marker) => marker.id === requestedMarkerId),
    );
    if (!revisionWithMarker) {
      return;
    }

    if (revisionWithMarker.id !== selectedRevisionId) {
      setSelectedRevisionId(revisionWithMarker.id);
    }
    setSelectedMarkerId(requestedMarkerId);
  }, [requestedMarkerId, revisions, selectedRevisionId]);

  useEffect(() => {
    if (!selectedRevision) {
      return;
    }

    if (selectedMarkerId && selectedRevision.markers.some((marker) => marker.id === selectedMarkerId)) {
      return;
    }

    const fallbackMarker = requestedMarkerId && selectedRevision.markers.some((marker) => marker.id === requestedMarkerId)
      ? requestedMarkerId
      : null;
    setSelectedMarkerId(fallbackMarker);
  }, [selectedRevision, selectedMarkerId, requestedMarkerId]);

  useEffect(() => {
    const stored = window.localStorage.getItem("pc-workspace-sidebar-open");
    if (stored === "0") {
      setIsSidebarOpen(false);
      return;
    }
    if (stored === "1") {
      setIsSidebarOpen(true);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem("pc-workspace-sidebar-open", isSidebarOpen ? "1" : "0");
  }, [isSidebarOpen]);

  useEffect(() => {
    if (!selectedMarker) {
      return;
    }

    setEditSpecies(selectedMarker.species);
    setEditPotSize(selectedMarker.potSize ?? "");
    setEditLightNeeds(selectedMarker.lightNeeds ?? "");
    setEditNotes(selectedMarker.notes ?? "");
    setEditCadenceDays(selectedMarker.wateringCadenceDays ? String(selectedMarker.wateringCadenceDays) : "");
    setEditStatus(selectedMarker.status);
  }, [selectedMarker]);

  useEffect(() => {
    const query = species.trim();
    if (query.length < 2) {
      setCatalogSuggestions([]);
      setCatalogLoading(false);
      return;
    }

    let cancelled = false;
    setCatalogLoading(true);
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch(`/api/plants/catalog?q=${encodeURIComponent(query)}&limit=6`);
          if (!response.ok) {
            throw new Error("catalog-query-failed");
          }

          const payload = (await response.json()) as { items?: CatalogSuggestion[] };
          if (!cancelled) {
            setCatalogSuggestions(payload.items ?? []);
          }
        } catch {
          if (!cancelled) {
            setCatalogSuggestions([]);
          }
        } finally {
          if (!cancelled) {
            setCatalogLoading(false);
          }
        }
      })();
    }, 260);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [species]);

  function applyCatalogSuggestion(item: CatalogSuggestion) {
    setSpecies(item.species);
    setNewPotSize((current) => (current.trim() ? current : item.potSizeBaseline ?? ""));
    setNewLightNeeds((current) => (current.trim() ? current : item.lightNeeds ?? ""));
    setNewCadenceDays((current) =>
      current.trim() ? current : item.wateringCadenceDays ? String(item.wateringCadenceDays) : "",
    );
    setNotes((current) => (current.trim() ? current : item.careSummary ?? ""));
    setStatusMessage(`Applied baseline care profile from catalog: ${item.title}`);
  }

  const loadMarkerTasks = useCallback(
    async (markerId: string | null) => {
      if (!markerId) {
        setMarkerTasks([]);
        return;
      }

      setLoadingMarkerTasks(true);
      try {
        const response = await fetch(
          `/api/tasks?markerId=${encodeURIComponent(markerId)}&status=OPEN&dateWindow=all&planId=${encodeURIComponent(planId)}`,
        );

        if (!response.ok) {
          throw new Error("task-load-failed");
        }

        const payload = (await response.json()) as { tasks?: MarkerTask[] };
        setMarkerTasks(payload.tasks ?? []);
      } catch {
        setMarkerTasks([]);
      } finally {
        setLoadingMarkerTasks(false);
      }
    },
    [planId],
  );

  useEffect(() => {
    void loadMarkerTasks(selectedMarkerId);
  }, [loadMarkerTasks, selectedMarkerId]);

  async function createRevision() {
    const response = await fetch(`/api/plans/${planId}/revisions`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ basedOnRevisionNo: selectedRevision?.revisionNo }),
    });

    if (!response.ok) {
      setStatusMessage("Unable to create revision");
      return;
    }

    setStatusMessage("New draft revision created.");
    router.refresh();
  }

  async function saveRevisionNotes() {
    if (!selectedRevision || !canEdit) {
      return;
    }

    try {
      setSavingRevision(true);
      const response = await fetch(`/api/plans/${planId}/revisions`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          revisionId: selectedRevision.id,
          notes: revisionNotesDraft.trim() || null,
        }),
      });

      if (!response.ok) {
        throw new Error("revision-save-failed");
      }

      setStatusMessage("Revision notes saved.");
      router.refresh();
    } catch {
      setStatusMessage("Unable to save revision notes.");
    } finally {
      setSavingRevision(false);
    }
  }

  async function publishShareLink() {
    const response = await fetch(`/api/plans/${planId}/shares`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revisionId: selectedRevision?.id, expiresInDays: 14 }),
    });

    if (!response.ok) {
      setStatusMessage("Unable to publish share link");
      return;
    }

    const data = (await response.json()) as { shareUrl: string };
    const absolute = `${window.location.origin}${data.shareUrl}`;
    setShareUrl(absolute);
    setStatusMessage("Client share link created.");
    router.refresh();
  }

  async function createMarker(position: Vec3, normal: Vec3) {
    if (!canEdit) {
      return;
    }

    if (!selectedRevision || !species.trim()) {
      setStatusMessage("Add a species name first.");
      return;
    }

    let cadenceValue: number | undefined;
    if (newCadenceDays.trim()) {
      const parsed = Number(newCadenceDays);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 365) {
        setStatusMessage("Watering cadence must be between 1 and 365 days.");
        return;
      }
      cadenceValue = Math.round(parsed);
    }

    const payload = {
      revisionId: selectedRevision.id,
      species: species.trim(),
      potSize: newPotSize.trim() || undefined,
      lightNeeds: newLightNeeds.trim() || undefined,
      wateringCadenceDays: cadenceValue,
      notes: notes.trim() || undefined,
      position,
      normal,
    };

    try {
      const response = await fetch(`/api/plans/${planId}/markers`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error("marker-create-failed");
      }

      const body = (await response.json().catch(() => null)) as { autoPhoto?: unknown; marker?: { id?: string } } | null;
      setStatusMessage(body?.autoPhoto ? "Marker created with Plant Circle image." : "Marker created.");
      if (body?.marker?.id) {
        setSelectedMarkerId(body.marker.id);
        setIsSidebarOpen(true);
      }
      setPlaceMode(false);
      setSpecies("");
      setNewPotSize("");
      setNewLightNeeds("");
      setNewCadenceDays("");
      setNotes("");
      setCatalogSuggestions([]);
      router.refresh();
    } catch {
      await enqueueMutation("CREATE_MARKER", payload);
      setStatusMessage("Offline: marker queued and will sync automatically.");
      setPlaceMode(false);
    }
  }

  async function saveMarkerEdits() {
    if (!selectedMarker || !canEdit) {
      return;
    }

    const trimmedSpecies = editSpecies.trim();
    if (!trimmedSpecies) {
      setStatusMessage("Marker species is required.");
      return;
    }

    let cadenceValue: number | null = null;
    if (editCadenceDays.trim()) {
      const parsed = Number(editCadenceDays);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 365) {
        setStatusMessage("Watering cadence must be between 1 and 365 days.");
        return;
      }
      cadenceValue = Math.round(parsed);
    }

    const payload = {
      species: trimmedSpecies,
      potSize: editPotSize.trim() || undefined,
      lightNeeds: editLightNeeds.trim() || undefined,
      notes: editNotes.trim() || undefined,
      status: editStatus,
      wateringCadenceDays: cadenceValue,
    };

    try {
      setSavingMarker(true);
      const response = await fetch(`/api/markers/${selectedMarker.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error("update-failed");
      }

      setStatusMessage("Marker details updated.");
      router.refresh();
    } catch {
      await enqueueMutation("UPDATE_MARKER", {
        markerId: selectedMarker.id,
        ...payload,
      });
      setStatusMessage("Offline: marker edit queued.");
    } finally {
      setSavingMarker(false);
    }
  }

  async function uploadMarkerImage() {
    if (!selectedMarker || !imageFile || !canEdit) {
      return;
    }

    const form = new FormData();
    form.append("file", imageFile);

    const response = await fetch(`/api/markers/${selectedMarker.id}/photos`, {
      method: "POST",
      body: form,
    });

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setStatusMessage(body?.error ?? "Image upload failed");
      return;
    }

    setImageFile(null);
    setStatusMessage("Marker image uploaded.");
    router.refresh();
  }

  async function autoAttachPlantCircleImage() {
    if (!selectedMarker || !canEdit) {
      return;
    }

    try {
      setAutoImageLoading(true);
      const response = await fetch(`/api/markers/${selectedMarker.id}/auto-photo`, {
        method: "POST",
      });

      if (!response.ok) {
        const body = await response.json().catch(() => null);
        setStatusMessage(body?.error ?? "Could not find a Plant Circle image");
        return;
      }

      setStatusMessage("Plant Circle image attached.");
      router.refresh();
    } finally {
      setAutoImageLoading(false);
    }
  }

  async function deleteSelectedMarker() {
    if (!selectedMarker || !canEdit) {
      return;
    }

    const accepted = window.confirm(`Delete marker "${selectedMarker.species}"? This cannot be undone.`);
    if (!accepted) {
      return;
    }

    const response = await fetch(`/api/markers/${selectedMarker.id}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setStatusMessage(body?.error ?? "Failed to delete marker.");
      return;
    }

    setSelectedMarkerId(null);
    setStatusMessage("Marker deleted.");
    router.refresh();
  }

  async function completeTaskFromWorkspace(taskId: string) {
    const proofFile = taskProofFiles[taskId] ?? null;
    let uploadedProofPhotos: string[] | undefined;

    try {
      setCompletingTaskId(taskId);
      if (proofFile) {
        const form = new FormData();
        form.append("file", proofFile);

        const uploadResponse = await fetch(`/api/tasks/${taskId}/proof-photos`, {
          method: "POST",
          body: form,
        });

        if (!uploadResponse.ok) {
          throw new Error("task-proof-upload-failed");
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
        throw new Error("task-complete-failed");
      }

      setTaskProofFiles((current) => ({ ...current, [taskId]: null }));
      setStatusMessage("Care task completed.");
      await loadMarkerTasks(selectedMarkerId);
      router.refresh();
    } catch {
      await enqueueMutation("COMPLETE_TASK", { taskId });
      setStatusMessage(
        proofFile
          ? "Offline: care task completion queued (proof photo upload skipped until online)."
          : "Offline: care task completion queued.",
      );
    } finally {
      setCompletingTaskId(null);
    }
  }

  async function deletePlanWorkspace() {
    if (!canEdit) {
      return;
    }

    const accepted = window.confirm(
      "Delete this plan workspace? This will remove all revisions, markers, tasks, and share links for this plan.",
    );
    if (!accepted) {
      return;
    }

    const response = await fetch(`/api/plans/${planId}`, {
      method: "DELETE",
    });

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      setStatusMessage(body?.error ?? `Failed to delete plan (HTTP ${response.status})`);
      return;
    }

    window.location.assign("/app");
  }

  return (
    <div className="relative h-[84vh] min-h-[680px] w-full overflow-hidden rounded-2xl border border-emerald-900/15">
      <PlanViewer
        modelUrl={modelUrl}
        markers={(selectedRevision?.markers ?? []).map((marker) => ({
          id: marker.id,
          species: marker.species,
          status: marker.status,
          position: marker.position,
          photoUrl: marker.photos[0] ?? null,
          potSize: marker.potSize,
          lightNeeds: marker.lightNeeds,
          wateringCadenceDays: marker.wateringCadenceDays,
          notes: marker.notes,
          careState: marker.care.overdueTaskCount
            ? "DUE"
            : marker.care.openTaskCount
              ? "OPEN"
              : marker.care.lastCompletedAt
                ? "CLEAR"
                : null,
          openTaskCount: marker.care.openTaskCount,
          overdueTaskCount: marker.care.overdueTaskCount,
          nextDueAt: marker.care.nextDueAt,
          lastCompletedAt: marker.care.lastCompletedAt,
        }))}
        showGrid={showGrid}
        onToggleGrid={() => setShowGrid((prev) => !prev)}
        placeMode={placeMode}
        onPickSurface={createMarker}
        selectedMarkerId={selectedMarkerId ?? undefined}
        onSelectMarker={setSelectedMarkerId}
        className="h-full min-h-0 rounded-none border-none"
      />

      <div className="absolute right-3 top-3 z-20 flex max-w-[70vw] flex-wrap justify-end gap-2">
        {canEdit ? (
          <button
            className={`rounded-md px-3 py-2 text-sm font-medium ${placeMode ? "bg-amber-500 text-white" : "bg-emerald-700 text-white"}`}
            onClick={() => setPlaceMode((prev) => !prev)}
            type="button"
          >
            {placeMode ? "Cancel Placement" : "Place Marker"}
          </button>
        ) : null}
        <button
          className="relative overflow-hidden rounded-md border border-emerald-700 bg-white/90 px-3 py-2 pl-9 text-sm font-medium text-emerald-800"
          onClick={() => setShowGrid((prev) => !prev)}
          type="button"
        >
          <span
            aria-hidden
            className="absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 rounded-[3px] border border-emerald-700/50 bg-emerald-50"
            style={{
              backgroundImage:
                "repeating-linear-gradient(0deg, transparent 0, transparent 3px, rgba(16,85,60,0.3) 3px, rgba(16,85,60,0.3) 4px), repeating-linear-gradient(90deg, transparent 0, transparent 3px, rgba(16,85,60,0.3) 3px, rgba(16,85,60,0.3) 4px)",
            }}
          />
          {showGrid ? "Hide Grid" : "Show Grid"}
        </button>
        {canEdit ? (
          <button
            className="rounded-md border border-emerald-700 bg-white/90 px-3 py-2 text-sm font-medium text-emerald-800"
            onClick={createRevision}
            type="button"
          >
            Duplicate Revision
          </button>
        ) : null}
        {canPublish ? (
          <button
            className="rounded-md border border-emerald-700 bg-white/90 px-3 py-2 text-sm font-medium text-emerald-800"
            onClick={publishShareLink}
            type="button"
          >
            Publish + Share
          </button>
        ) : null}
        <button
          className="rounded-md border border-orange-500 bg-white/90 px-3 py-2 text-sm font-medium text-orange-700"
          onClick={() => void flushQueue()}
          type="button"
        >
          Sync Queue ({queuedCount})
        </button>
      </div>

      <aside
        className={`absolute bottom-3 left-3 top-3 z-20 overflow-hidden rounded-xl border border-emerald-900/20 bg-white/90 shadow-lg backdrop-blur transition-all duration-200 ${
          isSidebarOpen ? "w-[min(370px,92vw)]" : "w-12"
        }`}
        onWheelCapture={(event) => {
          event.stopPropagation();
        }}
      >
        <div className="flex h-full flex-col">
          <div className="flex items-center justify-between border-b border-emerald-900/10 px-2 py-2">
            <button
              className="h-8 w-8 rounded-md border border-emerald-900/20 bg-white/80 text-lg text-emerald-900"
              onClick={() => setIsSidebarOpen((prev) => !prev)}
              title={isSidebarOpen ? "Collapse sidebar" : "Expand sidebar"}
              type="button"
            >
              {isSidebarOpen ? "‹" : "›"}
            </button>
            {isSidebarOpen ? <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900/70">Workspace</p> : null}
          </div>

          {isSidebarOpen ? (
            <div className="space-y-3 overflow-y-auto p-3">
              <section className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                <h3 className="text-xs font-semibold uppercase text-emerald-900">Revision</h3>
                <select
                  className="mt-2 w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                  value={selectedRevision?.id ?? ""}
                  onChange={(event) => setSelectedRevisionId(event.target.value)}
                >
                  {revisions.map((revision) => (
                    <option key={revision.id} value={revision.id}>
                      Revision {revision.revisionNo} · {revision.status === "DRAFT" ? "In Progress" : "Published"}
                    </option>
                  ))}
                </select>
                {canEdit ? (
                  <div className="mt-2 space-y-2">
                    <textarea
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      rows={2}
                      value={revisionNotesDraft}
                      onChange={(event) => setRevisionNotesDraft(event.target.value)}
                      placeholder="Revision notes (what changed in this revision)"
                    />
                    <button
                      className="rounded-md border border-emerald-700 bg-white/90 px-3 py-2 text-xs font-medium text-emerald-800 disabled:opacity-60"
                      disabled={savingRevision}
                      onClick={() => void saveRevisionNotes()}
                      type="button"
                    >
                      {savingRevision ? "Saving..." : "Save Revision Notes"}
                    </button>
                  </div>
                ) : null}
                {shareUrl ? (
                  <p className="mt-2 break-all text-xs text-emerald-800">
                    Share URL: <a href={shareUrl}>{shareUrl}</a>
                  </p>
                ) : null}
              </section>

              {canEdit ? (
                <section className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                  <h3 className="text-xs font-semibold uppercase text-emerald-900">New Marker</h3>
                  <div className="mt-2 space-y-2">
                    <input
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      placeholder="Plant name / species"
                      list="species-catalog"
                      value={species}
                      onChange={(event) => setSpecies(event.target.value)}
                    />
                    <datalist id="species-catalog">
                      {plantCatalog.map((item) => (
                        <option key={item} value={item} />
                      ))}
                    </datalist>
                    {catalogLoading ? <p className="text-xs text-emerald-900/70">Looking up Plant Circle catalog...</p> : null}
                    {!catalogLoading && catalogSuggestions.length > 0 ? (
                      <div className="max-h-44 space-y-2 overflow-auto rounded-md border border-emerald-900/15 bg-white/75 p-2">
                        {catalogSuggestions.map((item) => (
                          <button
                            key={item.id}
                            className="w-full min-w-0 rounded-md border border-emerald-900/10 bg-white/90 p-2 text-left hover:border-emerald-700/40"
                            onClick={() => applyCatalogSuggestion(item)}
                            type="button"
                          >
                            <p className="break-words text-sm font-medium text-emerald-950">{item.title}</p>
                            {item.lightNeeds ? <p className="text-xs text-emerald-900/75">Light: {item.lightNeeds}</p> : null}
                            {item.wateringCadenceDays ? (
                              <p className="text-xs text-emerald-900/75">
                                Watering baseline: every {item.wateringCadenceDays} day(s)
                              </p>
                            ) : null}
                            {item.wateringGuidance ? (
                              <p className="line-clamp-3 break-words text-xs text-emerald-900/70">{item.wateringGuidance}</p>
                            ) : null}
                          </button>
                        ))}
                      </div>
                    ) : null}
                    <input
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      placeholder="Pot size baseline (optional)"
                      value={newPotSize}
                      onChange={(event) => setNewPotSize(event.target.value)}
                    />
                    <input
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      placeholder="Light needs baseline (optional)"
                      value={newLightNeeds}
                      onChange={(event) => setNewLightNeeds(event.target.value)}
                    />
                    <input
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      placeholder="Watering cadence baseline (days)"
                      value={newCadenceDays}
                      onChange={(event) => setNewCadenceDays(event.target.value)}
                      type="number"
                      min={1}
                      max={365}
                    />
                    <textarea
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      placeholder="Notes"
                      rows={3}
                      value={notes}
                      onChange={(event) => setNotes(event.target.value)}
                    />
                  </div>
                </section>
              ) : null}

              <section className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                <h3 className="text-xs font-semibold uppercase text-emerald-900">
                  Markers ({selectedRevision?.markers.length ?? 0})
                </h3>
                <div className="mt-2 max-h-[250px] space-y-2 overflow-auto pr-1">
                  {selectedRevision?.markers.map((marker) => (
                    <button
                      key={marker.id}
                      className={`w-full rounded-md border p-2 text-left text-sm ${
                        selectedMarkerId === marker.id
                          ? "border-emerald-600 bg-white/95"
                          : "border-emerald-900/10 bg-white/80"
                      }`}
                      onClick={() => setSelectedMarkerId(marker.id)}
                      type="button"
                    >
                      <div className="flex items-start gap-2">
                        {marker.photos[0] ? (
                          <Image
                            alt={`${marker.species} marker`}
                            className="h-10 w-10 shrink-0 rounded object-cover"
                            src={marker.photos[0]}
                            width={80}
                            height={80}
                            unoptimized
                          />
                        ) : (
                          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded border border-emerald-900/15 bg-emerald-50 text-[10px] font-medium text-emerald-700">
                            No img
                          </div>
                        )}

                        <div className="min-w-0 flex-1">
                          <p className="font-medium text-emerald-950">{marker.species}</p>
                          <p className="truncate text-xs text-emerald-900/70">{marker.notes ?? "No notes"}</p>
                          <p className="text-xs text-emerald-900/70">Status: {marker.status}</p>
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              {selectedMarker ? (
                <section className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                  <h3 className="text-xs font-semibold uppercase text-emerald-900">Care Checklist</h3>
                  <p className="mt-1 text-sm text-emerald-900/80">{selectedMarker.species}</p>
                  <p className="text-xs text-emerald-900/70">Next due: {formatDateTime(selectedMarker.care.nextDueAt)}</p>
                  <p className="text-xs text-emerald-900/70">
                    Last completed: {formatDateTime(selectedMarker.care.lastCompletedAt)}
                  </p>

                  {loadingMarkerTasks ? <p className="mt-3 text-sm text-emerald-900/70">Loading tasks...</p> : null}
                  {!loadingMarkerTasks && markerTasks.length === 0 ? (
                    <p className="mt-3 text-sm text-emerald-900/70">No open care tasks for this marker.</p>
                  ) : null}

                  <div className="mt-3 space-y-2">
                    {markerTasks.map((task) => (
                      <article
                        key={task.id}
                        className={`rounded-md border bg-white/85 p-3 ${
                          requestedTaskId === task.id ? "border-emerald-600" : "border-emerald-900/15"
                        }`}
                      >
                        <p className="text-sm font-medium text-emerald-950">Due {formatDateTime(task.dueAt)}</p>
                        <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-emerald-900/80">
                          {task.checklist.map((item) => (
                            <li key={item}>{item}</li>
                          ))}
                        </ul>
                        <button
                          className="mt-3 rounded-md bg-emerald-700 px-3 py-2 text-xs font-medium text-white disabled:bg-emerald-300"
                          disabled={completingTaskId === task.id}
                          onClick={() => void completeTaskFromWorkspace(task.id)}
                          type="button"
                        >
                          {completingTaskId === task.id ? "Completing..." : "Complete Task"}
                        </button>
                        <div className="mt-2 flex flex-col gap-2">
                          <input
                            className="w-full rounded-md border border-emerald-900/20 px-2 py-2 text-xs text-emerald-900"
                            type="file"
                            accept="image/*"
                            onChange={(event) =>
                              setTaskProofFiles((current) => ({
                                ...current,
                                [task.id]: event.target.files?.[0] ?? null,
                              }))
                            }
                          />
                          {task.proofPhotos.length > 0 ? (
                            <div>
                              <p className="text-[11px] text-emerald-900/70">Latest care photo</p>
                              <Image
                                alt={`${selectedMarker.species} care proof`}
                                className="mt-1 h-16 w-16 rounded object-cover"
                                src={task.proofPhotos[0]}
                                width={64}
                                height={64}
                                unoptimized
                              />
                            </div>
                          ) : null}
                        </div>
                      </article>
                    ))}
                  </div>
                </section>
              ) : null}

              {canEdit && selectedMarker ? (
                <section className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                  <h3 className="text-xs font-semibold uppercase text-emerald-900">Edit Selected Marker</h3>
                  <div className="mt-3 space-y-2">
                    <input
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      list="species-catalog"
                      value={editSpecies}
                      onChange={(event) => setEditSpecies(event.target.value)}
                      placeholder="Plant name / species"
                    />
                    <input
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      value={editPotSize}
                      onChange={(event) => setEditPotSize(event.target.value)}
                      placeholder="Pot size"
                    />
                    <input
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      value={editLightNeeds}
                      onChange={(event) => setEditLightNeeds(event.target.value)}
                      placeholder="Light needs"
                    />
                    <input
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      value={editCadenceDays}
                      onChange={(event) => setEditCadenceDays(event.target.value)}
                      placeholder="Watering cadence (days)"
                      type="number"
                      min={1}
                      max={365}
                    />
                    <select
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      value={editStatus}
                      onChange={(event) => setEditStatus(event.target.value as (typeof markerStates)[number])}
                    >
                      {markerStates.map((state) => (
                        <option key={state} value={state}>
                          {state}
                        </option>
                      ))}
                    </select>
                    <textarea
                      className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                      rows={3}
                      value={editNotes}
                      onChange={(event) => setEditNotes(event.target.value)}
                      placeholder="Notes"
                    />
                    <button
                      className="w-full rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white disabled:bg-emerald-300"
                      disabled={savingMarker}
                      onClick={() => void saveMarkerEdits()}
                      type="button"
                    >
                      {savingMarker ? "Saving..." : "Save Marker Details"}
                    </button>
                  </div>

                  <div className="mt-4 border-t border-emerald-900/10 pt-3">
                    <p className="text-xs uppercase text-emerald-900/70">Plant Image</p>
                    <div className="mt-2 flex flex-wrap items-center gap-2">
                      <input
                        className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                        type="file"
                        accept="image/*"
                        onChange={(event) => setImageFile(event.target.files?.[0] ?? null)}
                      />
                      <button
                        className="rounded-md border border-emerald-700 px-3 py-2 text-sm text-emerald-800"
                        onClick={() => void uploadMarkerImage()}
                        type="button"
                      >
                        Upload
                      </button>
                      <button
                        className="rounded-md border border-emerald-700 px-3 py-2 text-sm text-emerald-800 disabled:border-emerald-300 disabled:text-emerald-500"
                        disabled={autoImageLoading}
                        onClick={() => void autoAttachPlantCircleImage()}
                        type="button"
                      >
                        {autoImageLoading ? "Searching..." : "Auto from Plant Circle"}
                      </button>
                    </div>
                    {selectedMarker.photos.length > 0 ? (
                      <div className="mt-2 grid grid-cols-4 gap-2">
                        {selectedMarker.photos.map((photoUrl) => (
                          <Image
                            key={photoUrl}
                            alt="Marker plant"
                            className="h-16 w-full rounded object-cover"
                            src={photoUrl}
                            width={128}
                            height={64}
                            unoptimized
                          />
                        ))}
                      </div>
                    ) : (
                      <p className="mt-2 text-xs text-emerald-900/70">No photos uploaded yet.</p>
                    )}
                  </div>

                  <button
                    className="mt-4 w-full rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
                    onClick={() => void deleteSelectedMarker()}
                    type="button"
                  >
                    Delete Marker
                  </button>
                </section>
              ) : null}

              {canEdit ? (
                <button
                  className="w-full rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
                  onClick={() => void deletePlanWorkspace()}
                  type="button"
                >
                  Delete Plan
                </button>
              ) : null}
            </div>
          ) : (
            <button
              className="m-2 rounded-md border border-emerald-900/20 bg-white/80 px-2 py-1 text-[11px] font-medium text-emerald-900"
              onClick={() => setIsSidebarOpen(true)}
              type="button"
            >
              Open
            </button>
          )}
        </div>
      </aside>

      {statusMessage ? (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-20 -translate-x-1/2 rounded-md bg-white/92 px-3 py-2 text-sm text-emerald-900 shadow">
          {statusMessage}
        </div>
      ) : null}
    </div>
  );
}
