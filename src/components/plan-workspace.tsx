"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useRouter, useSearchParams } from "next/navigation";
import type { AppRole } from "@prisma/client";
import { PlanClientAccess } from "@/components/plan-client-access";
import { PlanViewer } from "@/components/plan-viewer";
import { useOfflineSync } from "@/hooks/useOfflineSync";
import { fileToPendingPhoto } from "@/lib/offline/photos";
import { plantCatalog } from "@/lib/plant-catalog";
import type { RevisionDTO, Vec3 } from "@/lib/contracts";

type PlanWorkspaceProps = {
  planId: string;
  modelUrl: string;
  revisions: RevisionDTO[];
  canEdit: boolean;
  canManageTasks: boolean;
  canPublish: boolean;
  canAdmin: boolean;
  currentUserId: string;
  assigneeOptions: Array<{
    id: string;
    label: string;
    role: AppRole;
  }>;
};

type MarkerTask = {
  id: string;
  status: "OPEN" | "DONE" | "SKIPPED";
  dueAt: string;
  checklist: string[];
  completedAt: string | null;
  proofPhotos: string[];
};

type CareNote = {
  id: string;
  body: string;
  photos: string[];
  createdAt: string;
  author: {
    id: string;
    name: string | null;
    email: string | null;
  };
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
type SidebarPanel = "REVISION" | "NEW_MARKER" | "MARKERS" | "CARE" | "EDIT";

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

export function PlanWorkspace({
  planId,
  modelUrl,
  revisions,
  canEdit,
  canManageTasks,
  canPublish,
  canAdmin,
  currentUserId,
  assigneeOptions,
}: PlanWorkspaceProps) {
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
  const [clientAccessOpen, setClientAccessOpen] = useState(false);
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [fieldMode, setFieldMode] = useState(false);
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
  const [manualTaskDueAt, setManualTaskDueAt] = useState("");
  const [manualTaskAssigneeId, setManualTaskAssigneeId] = useState("");
  const [manualTaskChecklist, setManualTaskChecklist] = useState(
    ["Inspect soil moisture", "Check leaves for pests/damage", "Confirm light suitability", "Water and clean area"].join(
      "\n",
    ),
  );
  const [creatingManualTask, setCreatingManualTask] = useState(false);
  const [careNotes, setCareNotes] = useState<CareNote[]>([]);
  const [loadingCareNotes, setLoadingCareNotes] = useState(false);
  const [newCareNoteBody, setNewCareNoteBody] = useState("");
  const [newCareNoteFile, setNewCareNoteFile] = useState<File | null>(null);
  const [savingCareNote, setSavingCareNote] = useState(false);
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);
  const [sidebarPanel, setSidebarPanel] = useState<SidebarPanel>(requestedMarkerId ? "CARE" : "MARKERS");
  const checklistSectionRef = useRef<HTMLElement | null>(null);
  const noteSectionRef = useRef<HTMLElement | null>(null);
  const timelineSectionRef = useRef<HTMLElement | null>(null);

  const selectedRevision = useMemo(
    () => revisions.find((revision) => revision.id === selectedRevisionId) ?? revisions[0],
    [revisions, selectedRevisionId],
  );

  const selectedMarker = useMemo(
    () => selectedRevision?.markers.find((marker) => marker.id === selectedMarkerId) ?? null,
    [selectedRevision, selectedMarkerId],
  );
  const sortedMarkers = useMemo(() => {
    const markers = selectedRevision?.markers ?? [];
    if (!fieldMode) {
      return markers;
    }

    const withIndex = markers.map((marker, index) => ({ marker, index }));
    withIndex.sort((left, right) => {
      const overdueDiff = right.marker.care.overdueTaskCount - left.marker.care.overdueTaskCount;
      if (overdueDiff !== 0) {
        return overdueDiff;
      }

      const openDiff = right.marker.care.openTaskCount - left.marker.care.openTaskCount;
      if (openDiff !== 0) {
        return openDiff;
      }

      const leftDue = left.marker.care.nextDueAt ? new Date(left.marker.care.nextDueAt).getTime() : Number.POSITIVE_INFINITY;
      const rightDue = right.marker.care.nextDueAt ? new Date(right.marker.care.nextDueAt).getTime() : Number.POSITIVE_INFINITY;
      if (leftDue !== rightDue) {
        return leftDue - rightDue;
      }

      const speciesDiff = left.marker.species.localeCompare(right.marker.species);
      if (speciesDiff !== 0) {
        return speciesDiff;
      }

      return left.index - right.index;
    });

    return withIndex.map((entry) => entry.marker);
  }, [fieldMode, selectedRevision?.markers]);
  const isFieldModeEligible = selectedRevision?.status === "PUBLISHED";
  const openMarkerTasks = useMemo(() => markerTasks.filter((task) => task.status === "OPEN"), [markerTasks]);
  const nextOpenTask = openMarkerTasks[0] ?? null;
  const careTimeline = useMemo(() => {
    const taskEntries = markerTasks.map((task) => {
      const occurredAt = task.completedAt ?? task.dueAt;
      return {
        id: `task-${task.id}`,
        occurredAt,
        kind: "task" as const,
        title:
          task.status === "DONE"
            ? "Task completed"
            : task.status === "SKIPPED"
              ? "Task skipped"
              : "Task scheduled/open",
        subtitle: `${task.status} · due ${formatDateTime(task.dueAt)}`,
        body: task.checklist.join(" • "),
        photos: task.proofPhotos,
      };
    });

    const noteEntries = careNotes.map((note) => ({
      id: `note-${note.id}`,
      occurredAt: note.createdAt,
      kind: "note" as const,
      title: "Care note logged",
      subtitle: `${note.author.name ?? note.author.email ?? "Team"} · ${formatDateTime(note.createdAt)}`,
      body: note.body,
      photos: note.photos,
    }));

    return [...taskEntries, ...noteEntries].sort(
      (left, right) => new Date(right.occurredAt).getTime() - new Date(left.occurredAt).getTime(),
    );
  }, [careNotes, markerTasks]);
  const visibleCareNotes = useMemo(
    () => (fieldMode && isMobileViewport ? careNotes.slice(0, 3) : careNotes),
    [careNotes, fieldMode, isMobileViewport],
  );
  const visibleTimelineEvents = useMemo(
    () => (fieldMode && isMobileViewport ? careTimeline.slice(0, 6) : careTimeline),
    [careTimeline, fieldMode, isMobileViewport],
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
    if (!isFieldModeEligible && fieldMode) {
      setFieldMode(false);
    }
  }, [fieldMode, isFieldModeEligible]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const media = window.matchMedia("(max-width: 900px)");
    const update = () => setIsMobileViewport(media.matches);
    update();
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  useEffect(() => {
    if (!selectedRevisionId || !isFieldModeEligible || typeof window === "undefined") {
      return;
    }

    if (isMobileViewport) {
      setFieldMode(true);
      setIsSidebarOpen(false);
    }
  }, [isFieldModeEligible, isMobileViewport, selectedRevisionId]);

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
    setCareNotes(
      selectedMarker.careNotes.map((note) => ({
        id: note.id,
        body: note.body,
        photos: note.photos,
        createdAt: typeof note.createdAt === "string" ? note.createdAt : note.createdAt.toISOString(),
        author: note.author,
      })),
    );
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
        const response = await fetch(`/api/tasks?markerId=${encodeURIComponent(markerId)}&dateWindow=all&planId=${encodeURIComponent(planId)}`);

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

  const loadCareNotes = useCallback(async (markerId: string | null) => {
    if (!markerId) {
      setCareNotes([]);
      return;
    }

    setLoadingCareNotes(true);
    try {
      const response = await fetch(`/api/markers/${markerId}/care-notes?planId=${encodeURIComponent(planId)}&limit=30`);
      if (!response.ok) {
        throw new Error("care-notes-load-failed");
      }

      const payload = (await response.json()) as { notes?: CareNote[] };
      setCareNotes(payload.notes ?? []);
    } catch {
      setCareNotes([]);
    } finally {
      setLoadingCareNotes(false);
    }
  }, [planId]);

  useEffect(() => {
    void loadMarkerTasks(selectedMarkerId);
  }, [loadMarkerTasks, selectedMarkerId]);

  useEffect(() => {
    void loadCareNotes(selectedMarkerId);
  }, [loadCareNotes, selectedMarkerId]);

  useEffect(() => {
    const now = new Date();
    now.setHours(now.getHours() + 2);
    const isoLocal = new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
    setManualTaskDueAt(isoLocal);
    setManualTaskAssigneeId(canManageTasks ? currentUserId : "");
    setNewCareNoteBody("");
    setNewCareNoteFile(null);
  }, [canManageTasks, currentUserId, selectedMarkerId]);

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
      const pendingProofPhotos = proofFile ? [await fileToPendingPhoto(proofFile)] : [];
      await enqueueMutation("COMPLETE_TASK", { taskId, pendingProofPhotos });
      setStatusMessage(
        proofFile
          ? "Offline: care task completion queued with photo."
          : "Offline: care task completion queued.",
      );
    } finally {
      setCompletingTaskId(null);
    }
  }

  async function createManualTaskForMarker() {
    if (!selectedMarker || !canManageTasks) {
      return;
    }

    const dueAtDate = new Date(manualTaskDueAt);
    if (Number.isNaN(dueAtDate.getTime())) {
      setStatusMessage("Pick a valid due date/time for the care task.");
      return;
    }

    const checklist = manualTaskChecklist
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean)
      .slice(0, 12);

    if (checklist.length === 0) {
      setStatusMessage("Add at least one checklist item.");
      return;
    }

    try {
      setCreatingManualTask(true);
      const response = await fetch("/api/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          markerId: selectedMarker.id,
          dueAt: dueAtDate.toISOString(),
          checklist,
          assigneeId: manualTaskAssigneeId || undefined,
        }),
      });

      if (!response.ok) {
        throw new Error("manual-task-create-failed");
      }

      setStatusMessage("Manual care task added.");
      await loadMarkerTasks(selectedMarker.id);
      router.refresh();
    } catch {
      await enqueueMutation("CREATE_TASK", {
        markerId: selectedMarker.id,
        dueAt: dueAtDate.toISOString(),
        checklist,
        assigneeId: manualTaskAssigneeId || null,
      });
      setStatusMessage("Offline: manual care task queued.");
    } finally {
      setCreatingManualTask(false);
    }
  }

  async function addCareNoteForMarker() {
    if (!selectedMarker || !canManageTasks) {
      return;
    }

    const trimmed = newCareNoteBody.trim();
    if (!trimmed && !newCareNoteFile) {
      setStatusMessage("Add a note or attach a photo before saving.");
      return;
    }

    try {
      setSavingCareNote(true);
      let uploadedPhotoUrl: string | null = null;

      if (newCareNoteFile) {
        const form = new FormData();
        form.append("file", newCareNoteFile);
        const uploadResponse = await fetch(`/api/markers/${selectedMarker.id}/photos`, {
          method: "POST",
          body: form,
        });

        if (!uploadResponse.ok) {
          throw new Error("care-note-photo-upload-failed");
        }

        const uploadBody = (await uploadResponse.json()) as { imageUrl?: string };
        uploadedPhotoUrl = uploadBody.imageUrl ?? null;
      }

      const response = await fetch(`/api/markers/${selectedMarker.id}/care-notes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body: trimmed || "Photo note",
          photos: uploadedPhotoUrl ? [uploadedPhotoUrl] : [],
        }),
      });

      if (!response.ok) {
        throw new Error("care-note-create-failed");
      }

      setNewCareNoteBody("");
      setNewCareNoteFile(null);
      setStatusMessage("Care note saved.");
      await loadCareNotes(selectedMarker.id);
      router.refresh();
    } catch {
      const trimmedForQueue = trimmed || "Photo note";
      const pendingPhotos = newCareNoteFile ? [await fileToPendingPhoto(newCareNoteFile)] : [];
      await enqueueMutation("CREATE_CARE_NOTE", {
        markerId: selectedMarker.id,
        body: trimmedForQueue,
        photos: [],
        pendingPhotos,
      });
      setStatusMessage(
        newCareNoteFile
          ? "Offline: care note queued with photo."
          : "Offline: care note queued.",
      );
    } finally {
      setSavingCareNote(false);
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

  function handleSelectMarker(markerId: string) {
    setSelectedMarkerId(markerId);
    setSidebarPanel("CARE");
    setIsSidebarOpen(false);
  }

  function openSidebarPanel(panel: SidebarPanel) {
    setSidebarPanel(panel);
    setIsSidebarOpen(true);
  }

  function clearSelectedMarker() {
    setSelectedMarkerId(null);
  }

  const controlButtonClass = `rounded-md whitespace-nowrap font-medium ${
    isMobileViewport ? "px-2 py-1.5 text-[11px] leading-tight" : "px-3 py-2 text-sm"
  }`;

  const toolbarClassName = isMobileViewport
    ? "absolute left-3 right-3 top-3 z-20 flex gap-1.5 overflow-x-auto rounded-xl border border-emerald-900/20 bg-white/90 p-1.5 shadow-lg backdrop-blur"
    : "absolute right-3 top-3 z-20 flex max-w-[70vw] flex-wrap justify-end gap-2";

  const sidebarClassName = isMobileViewport
    ? `absolute inset-x-2 bottom-2 z-30 overflow-hidden rounded-xl border border-emerald-900/20 bg-white/95 shadow-lg backdrop-blur transition-transform duration-200 ${
        isSidebarOpen ? "h-[70vh] translate-y-0" : "h-[70vh] translate-y-[calc(100%-44px)]"
      }`
    : `absolute bottom-3 left-3 top-3 z-20 overflow-hidden rounded-xl border border-emerald-900/20 bg-white/90 shadow-lg backdrop-blur transition-all duration-200 ${
        isSidebarOpen ? (fieldMode ? "w-[min(460px,94vw)]" : "w-[min(370px,92vw)]") : "w-12"
      }`;

  const showMarkerQuickCard = selectedMarker && !isSidebarOpen;

  async function completeTopOpenTaskFromQuickCard() {
    if (!nextOpenTask) {
      return;
    }
    await completeTaskFromWorkspace(nextOpenTask.id);
  }

  function jumpToSection(section: "checklist" | "note" | "timeline") {
    const target =
      section === "checklist"
        ? checklistSectionRef.current
        : section === "note"
          ? noteSectionRef.current
          : timelineSectionRef.current;
    if (!target) {
      return;
    }
    target.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  return (
    <div className="relative h-[84vh] min-h-[620px] w-full overflow-hidden rounded-2xl border border-emerald-900/15">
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
        onSelectMarker={handleSelectMarker}
        className="h-full min-h-0 rounded-none border-none"
      />

      <div className={toolbarClassName}>
        {canEdit && !fieldMode ? (
          <button
            className={`${controlButtonClass} shrink-0 ${placeMode ? "bg-amber-500 text-white" : "bg-emerald-700 text-white"}`}
            onClick={() =>
              setPlaceMode((prev) => {
                const next = !prev;
                if (next) {
                  openSidebarPanel("NEW_MARKER");
                }
                return next;
              })
            }
            type="button"
          >
            {isMobileViewport ? (placeMode ? "Cancel" : "Place") : placeMode ? "Cancel Placement" : "Place Marker"}
          </button>
        ) : null}
        <button
          className={`${controlButtonClass} shrink-0 border border-emerald-700 bg-white/90 text-emerald-800`}
          onClick={() => openSidebarPanel("MARKERS")}
          type="button"
        >
          Markers
        </button>
        {selectedMarker ? (
          <button
            className={`${controlButtonClass} shrink-0 border border-emerald-700 bg-white/90 text-emerald-800`}
            onClick={() => openSidebarPanel("CARE")}
            type="button"
          >
            {isMobileViewport ? "Care" : "Care Details"}
          </button>
        ) : null}
        {canEdit && selectedMarker && !fieldMode ? (
          <button
            className={`${controlButtonClass} shrink-0 border border-emerald-700 bg-white/90 text-emerald-800`}
            onClick={() => openSidebarPanel("EDIT")}
            type="button"
          >
            {isMobileViewport ? "Edit" : "Edit Marker"}
          </button>
        ) : null}
        {canAdmin ? (
          <button
            className={`${controlButtonClass} shrink-0 border border-emerald-700 bg-white/90 text-emerald-800`}
            onClick={() => openSidebarPanel("REVISION")}
            type="button"
          >
            {isMobileViewport ? "Rev" : "Revision"}
          </button>
        ) : null}
        <button
          className={`${controlButtonClass} relative shrink-0 overflow-hidden border border-emerald-700 bg-white/90 text-emerald-800 ${
            isMobileViewport ? "pl-7" : "pl-9"
          }`}
          onClick={() => setShowGrid((prev) => !prev)}
          type="button"
        >
          <span
            aria-hidden
            className={`absolute top-1/2 -translate-y-1/2 rounded-[3px] border border-emerald-700/50 bg-emerald-50 ${
              isMobileViewport ? "left-1.5 h-3.5 w-3.5" : "left-2 h-4 w-4"
            }`}
            style={{
              backgroundImage:
                "repeating-linear-gradient(0deg, transparent 0, transparent 3px, rgba(16,85,60,0.3) 3px, rgba(16,85,60,0.3) 4px), repeating-linear-gradient(90deg, transparent 0, transparent 3px, rgba(16,85,60,0.3) 3px, rgba(16,85,60,0.3) 4px)",
            }}
          />
          {isMobileViewport ? "Grid" : showGrid ? "Hide Grid" : "Show Grid"}
        </button>
        {canEdit ? (
          <button
            className={`${controlButtonClass} shrink-0 border border-emerald-700 bg-white/90 text-emerald-800`}
            onClick={createRevision}
            type="button"
          >
            {isMobileViewport ? "Duplicate" : "Duplicate Revision"}
          </button>
        ) : null}
        {canPublish ? (
          <button
            className={`${controlButtonClass} shrink-0 border border-emerald-700 bg-white/90 text-emerald-800`}
            onClick={publishShareLink}
            type="button"
          >
            {isMobileViewport ? "Publish" : "Publish + Share"}
          </button>
        ) : null}
        {canAdmin ? (
          <button
            className={`${controlButtonClass} shrink-0 border border-emerald-700 bg-white/90 text-emerald-800`}
            onClick={() => setClientAccessOpen((prev) => !prev)}
            type="button"
          >
            {isMobileViewport ? "Client" : clientAccessOpen ? "Close Client Access" : "Client Access"}
          </button>
        ) : null}
        {isFieldModeEligible ? (
          <button
            className={`${controlButtonClass} shrink-0 ${
              fieldMode ? "bg-emerald-800 text-white" : "border border-emerald-700 bg-white/90 text-emerald-800"
            }`}
            onClick={() => setFieldMode((prev) => !prev)}
            type="button"
          >
            {isMobileViewport ? "Field" : fieldMode ? "Exit Field Mode" : "Field Mode"}
          </button>
        ) : null}
        <button
          className={`${controlButtonClass} shrink-0 border border-orange-500 bg-white/90 text-orange-700`}
          onClick={() => void flushQueue()}
          type="button"
        >
          {isMobileViewport ? `Sync (${queuedCount})` : `Sync Queue (${queuedCount})`}
        </button>
      </div>
      {canAdmin && clientAccessOpen ? (
        <div
          className={`absolute z-30 ${
            isMobileViewport ? "inset-x-3 top-16 max-h-[56vh]" : "right-3 top-16 w-[min(560px,88vw)] max-h-[72vh]"
          } overflow-y-auto rounded-xl border border-emerald-900/20 bg-white/96 p-3 shadow-xl backdrop-blur`}
        >
          <div className="mb-2 flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900/70">Client Access</p>
            <button
              className="rounded-md border border-emerald-700 px-2 py-1 text-xs font-medium text-emerald-800"
              onClick={() => setClientAccessOpen(false)}
              type="button"
            >
              Close
            </button>
          </div>
          <PlanClientAccess planId={planId} />
        </div>
      ) : null}

      {showMarkerQuickCard ? (
        <div
          className={`absolute inset-x-3 z-20 rounded-xl border border-emerald-900/20 bg-white/92 p-3 shadow-lg backdrop-blur ${
            isMobileViewport ? "bottom-20" : "bottom-3 left-1/2 w-[min(720px,calc(100%-1.5rem))] -translate-x-1/2"
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-emerald-950">{selectedMarker.species}</p>
              <p className="text-xs text-emerald-900/70">
                Open: {selectedMarker.care.openTaskCount} · Overdue: {selectedMarker.care.overdueTaskCount}
              </p>
              <p className="text-xs text-emerald-900/70">
                {nextOpenTask ? `Next action due ${formatDateTime(nextOpenTask.dueAt)}` : "No open tasks right now"}
              </p>
            </div>
            <button
              className="rounded-md border border-emerald-700 px-2 py-1 text-xs font-medium text-emerald-800"
              onClick={clearSelectedMarker}
              type="button"
            >
              Clear
            </button>
          </div>
          <div className="mt-2 flex gap-2">
            <button
              className="flex-1 rounded-md border border-emerald-700 bg-white px-2 py-2 text-xs font-medium text-emerald-800"
              onClick={() => openSidebarPanel("CARE")}
              type="button"
            >
              View Details
            </button>
            <button
              className="flex-1 rounded-md bg-emerald-700 px-2 py-2 text-xs font-semibold text-white disabled:bg-emerald-300"
              disabled={!nextOpenTask}
              onClick={() => void completeTopOpenTaskFromQuickCard()}
              type="button"
            >
              {nextOpenTask ? "Complete Next Task" : "No Task To Complete"}
            </button>
          </div>
        </div>
      ) : null}
      {isMobileViewport && !selectedMarker ? (
        <div className="pointer-events-none absolute bottom-20 left-1/2 z-10 -translate-x-1/2 rounded-md bg-white/85 px-3 py-1.5 text-[11px] text-emerald-900 shadow">
          Tap a plant marker to open quick care details.
        </div>
      ) : null}

      <aside
        className={sidebarClassName}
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
              {isMobileViewport ? (isSidebarOpen ? "▾" : "▴") : isSidebarOpen ? "‹" : "›"}
            </button>
            {isSidebarOpen ? <p className="text-xs font-semibold uppercase tracking-wide text-emerald-900/70">Workspace</p> : null}
          </div>

          {isSidebarOpen ? (
            <>
            <div
              className={`space-y-3 overflow-y-auto p-3 ${fieldMode && isMobileViewport && selectedMarker ? "pb-20" : ""}`}
            >
              {sidebarPanel === "REVISION" ? (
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
                {fieldMode ? (
                  <p className="mt-2 text-xs font-medium text-emerald-900/80">
                    Field Mode is active for this published revision.
                  </p>
                ) : null}
                {canAdmin ? (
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
              ) : null}

              {sidebarPanel === "NEW_MARKER" && canEdit && !fieldMode ? (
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

              {sidebarPanel === "MARKERS" ? (
              <section className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                <h3 className="text-xs font-semibold uppercase text-emerald-900">
                  Markers ({sortedMarkers.length})
                </h3>
                <div className="mt-2 max-h-[250px] space-y-2 overflow-auto pr-1">
                  {sortedMarkers.map((marker) => (
                    <button
                      key={marker.id}
                      className={`w-full rounded-md border p-2 text-left text-sm ${
                        selectedMarkerId === marker.id
                          ? "border-emerald-600 bg-white/95"
                          : "border-emerald-900/10 bg-white/80"
                      } ${fieldMode ? "min-h-16" : ""}`}
                      onClick={() => {
                        setSelectedMarkerId(marker.id);
                        openSidebarPanel("CARE");
                      }}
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
                          <p className={`font-medium text-emerald-950 ${fieldMode ? "text-base" : ""}`}>{marker.species}</p>
                          <p className="truncate text-xs text-emerald-900/70">{marker.notes ?? "No notes"}</p>
                          <p className="text-xs text-emerald-900/70">Status: {marker.status}</p>
                          {fieldMode ? (
                            <p className="text-xs text-emerald-900/70">
                              Open: {marker.care.openTaskCount} · Overdue: {marker.care.overdueTaskCount} · Next:{" "}
                              {formatDateTime(marker.care.nextDueAt)}
                            </p>
                          ) : null}
                        </div>
                      </div>
                    </button>
                  ))}
                </div>
              </section>
              ) : null}

              {sidebarPanel === "CARE" && !selectedMarker ? (
                <section className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                  <h3 className="text-xs font-semibold uppercase text-emerald-900">Care Details</h3>
                  <p className="mt-1 text-sm text-emerald-900/75">Select a plant marker from the 3D plan or open the Markers panel.</p>
                </section>
              ) : null}

              {sidebarPanel === "CARE" && selectedMarker ? (
                <section ref={checklistSectionRef} className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                  <h3 className="text-xs font-semibold uppercase text-emerald-900">Care Checklist</h3>
                  <p className={`mt-1 text-emerald-900/80 ${fieldMode ? "text-base font-medium" : "text-sm"}`}>
                    {selectedMarker.species}
                  </p>
                  <p className="text-xs text-emerald-900/70">Next due: {formatDateTime(selectedMarker.care.nextDueAt)}</p>
                  {!fieldMode ? (
                    <p className="text-xs text-emerald-900/70">
                      Last completed: {formatDateTime(selectedMarker.care.lastCompletedAt)}
                    </p>
                  ) : null}

                  {fieldMode ? (
                    <div className="mt-3 rounded-md border border-emerald-700/30 bg-emerald-50/80 p-3">
                      <p className="text-[11px] font-semibold uppercase tracking-wide text-emerald-900/75">Next Action</p>
                      <p className="mt-1 text-sm text-emerald-950">
                        {nextOpenTask ? `Complete care task due ${formatDateTime(nextOpenTask.dueAt)}` : "No open tasks pending"}
                      </p>
                      <button
                        className="mt-2 w-full rounded-md bg-emerald-700 px-3 py-3 text-sm font-semibold text-white disabled:bg-emerald-300"
                        disabled={!nextOpenTask || (nextOpenTask ? completingTaskId === nextOpenTask.id : false)}
                        onClick={() => (nextOpenTask ? void completeTaskFromWorkspace(nextOpenTask.id) : undefined)}
                        type="button"
                      >
                        {nextOpenTask
                          ? completingTaskId === nextOpenTask.id
                            ? "Completing..."
                            : "Complete Next Task"
                          : "All Tasks Complete"}
                      </button>
                    </div>
                  ) : null}

                  {loadingMarkerTasks ? <p className="mt-3 text-sm text-emerald-900/70">Loading tasks...</p> : null}
                  {!loadingMarkerTasks && openMarkerTasks.length === 0 ? (
                    <p className="mt-3 text-sm text-emerald-900/70">No open care tasks for this marker.</p>
                  ) : null}

                  <div className="mt-3 space-y-2">
                    {openMarkerTasks.map((task) => (
                      <article
                        key={task.id}
                        className={`rounded-md border bg-white/85 p-3 ${
                          requestedTaskId === task.id ? "border-emerald-600" : "border-emerald-900/15"
                        }`}
                      >
                        <p className="text-sm font-medium text-emerald-950">Due {formatDateTime(task.dueAt)}</p>
                        {fieldMode ? (
                          <button
                            className="mt-2 rounded border border-emerald-700/30 px-2 py-1 text-[11px] text-emerald-800"
                            onClick={() => setExpandedTaskId((current) => (current === task.id ? null : task.id))}
                            type="button"
                          >
                            {expandedTaskId === task.id ? "Hide Steps" : "Show Steps"}
                          </button>
                        ) : null}
                        {!fieldMode || expandedTaskId === task.id ? (
                          <ul className="mt-2 list-disc space-y-1 pl-5 text-xs text-emerald-900/80">
                            {task.checklist.map((item) => (
                              <li key={item}>{item}</li>
                            ))}
                          </ul>
                        ) : null}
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

              {sidebarPanel === "CARE" && selectedMarker && canManageTasks && !(fieldMode && isMobileViewport) ? (
                <section className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                  <h3 className="text-xs font-semibold uppercase text-emerald-900">Manual Care Task</h3>
                  <p className="mt-1 text-xs text-emerald-900/70">
                    Add one-off care actions for this plant (outside the recurring watering cadence).
                  </p>
                  <div className="mt-2 space-y-2">
                    <label className="block text-xs font-medium text-emerald-900/80">
                      Due at
                      <input
                        className="mt-1 w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                        type="datetime-local"
                        value={manualTaskDueAt}
                        onChange={(event) => setManualTaskDueAt(event.target.value)}
                      />
                    </label>
                    <label className="block text-xs font-medium text-emerald-900/80">
                      Assignee (optional)
                      <select
                        className="mt-1 w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                        value={manualTaskAssigneeId}
                        onChange={(event) => setManualTaskAssigneeId(event.target.value)}
                      >
                        <option value="">Unassigned</option>
                        {assigneeOptions.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label} ({option.role})
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block text-xs font-medium text-emerald-900/80">
                      Checklist (one action per line)
                      <textarea
                        className="mt-1 w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                        rows={4}
                        value={manualTaskChecklist}
                        onChange={(event) => setManualTaskChecklist(event.target.value)}
                      />
                    </label>
                    <button
                      className="w-full rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white disabled:bg-emerald-300"
                      disabled={creatingManualTask}
                      onClick={() => void createManualTaskForMarker()}
                      type="button"
                    >
                      {creatingManualTask ? "Adding Task..." : "Add Manual Task"}
                    </button>
                  </div>
                </section>
              ) : null}

              {sidebarPanel === "CARE" && selectedMarker ? (
                <section ref={noteSectionRef} className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                  <h3 className="text-xs font-semibold uppercase text-emerald-900">Care Notes</h3>
                  <p className="mt-1 text-xs text-emerald-900/70">
                    Field updates tied to this plant with timestamp, notes, and optional photos.
                  </p>

                  {canManageTasks ? (
                    <div className="mt-2 space-y-2 rounded-md border border-emerald-900/10 bg-white/80 p-2">
                      <textarea
                        className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                        rows={3}
                        value={newCareNoteBody}
                        onChange={(event) => setNewCareNoteBody(event.target.value)}
                        placeholder="Observed moisture level, pruning action, pest signs, follow-up needed..."
                      />
                      <input
                        className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                        type="file"
                        accept="image/*"
                        onChange={(event) => setNewCareNoteFile(event.target.files?.[0] ?? null)}
                      />
                      <button
                        className="w-full rounded-md border border-emerald-700 bg-white/90 px-3 py-2 text-sm font-medium text-emerald-800 disabled:border-emerald-300 disabled:text-emerald-500"
                        disabled={savingCareNote}
                        onClick={() => void addCareNoteForMarker()}
                        type="button"
                      >
                        {savingCareNote ? "Saving Note..." : "Log Care Note"}
                      </button>
                    </div>
                  ) : null}

                  {loadingCareNotes ? <p className="mt-3 text-sm text-emerald-900/70">Loading note history...</p> : null}
                  {!loadingCareNotes && careNotes.length === 0 ? (
                    <p className="mt-3 text-sm text-emerald-900/70">No care notes logged yet.</p>
                  ) : null}
                  <div className="mt-3 space-y-2">
                    {visibleCareNotes.map((note) => (
                      <article key={note.id} className="rounded-md border border-emerald-900/15 bg-white/85 p-2">
                        <p className="text-[11px] text-emerald-900/70">
                          {formatDateTime(note.createdAt)} · {note.author.name ?? note.author.email ?? "Team"}
                        </p>
                        <p className="mt-1 whitespace-pre-wrap text-sm text-emerald-950">{note.body}</p>
                        {note.photos.length > 0 ? (
                          <div className="mt-2 grid grid-cols-4 gap-2">
                            {note.photos.map((photoUrl) => (
                              <Image
                                key={`${note.id}-${photoUrl}`}
                                alt="Care note photo"
                                className="h-14 w-full rounded object-cover"
                                src={photoUrl}
                                width={96}
                                height={56}
                                unoptimized
                              />
                            ))}
                          </div>
                        ) : null}
                      </article>
                    ))}
                  </div>
                  {fieldMode && isMobileViewport && careNotes.length > visibleCareNotes.length ? (
                    <p className="mt-2 text-xs text-emerald-900/70">Showing latest notes. Open timeline for full history.</p>
                  ) : null}
                </section>
              ) : null}

              {sidebarPanel === "CARE" && selectedMarker ? (
                <section ref={timelineSectionRef} className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                  <h3 className="text-xs font-semibold uppercase text-emerald-900">Care Timeline</h3>
                  <p className="mt-1 text-xs text-emerald-900/70">
                    Chronological history of care tasks, updates, and notes for this plant.
                  </p>

                  {careTimeline.length === 0 ? (
                    <p className="mt-3 text-sm text-emerald-900/70">No timeline events yet.</p>
                  ) : (
                    <div className="mt-3 space-y-2">
                      {visibleTimelineEvents.map((event) => (
                        <article key={event.id} className="rounded-md border border-emerald-900/15 bg-white/85 p-2">
                          <p className="text-[11px] font-medium text-emerald-900/80">{event.title}</p>
                          <p className="text-[11px] text-emerald-900/65">
                            {event.subtitle} · {formatDateTime(event.occurredAt)}
                          </p>
                          <p className="mt-1 whitespace-pre-wrap text-sm text-emerald-950">{event.body || "No details."}</p>
                          {event.photos.length > 0 ? (
                            <div className="mt-2 grid grid-cols-4 gap-2">
                              {event.photos.map((photoUrl) => (
                                <Image
                                  key={`${event.id}-${photoUrl}`}
                                  alt="Timeline photo"
                                  className="h-14 w-full rounded object-cover"
                                  src={photoUrl}
                                  width={96}
                                  height={56}
                                  unoptimized
                                />
                              ))}
                            </div>
                          ) : null}
                        </article>
                      ))}
                    </div>
                  )}
                  {fieldMode && isMobileViewport && careTimeline.length > visibleTimelineEvents.length ? (
                    <p className="mt-2 text-xs text-emerald-900/70">Showing latest timeline events.</p>
                  ) : null}
                </section>
              ) : null}

              {sidebarPanel === "EDIT" && canEdit && !selectedMarker ? (
                <section className="rounded-lg border border-emerald-900/15 bg-white/80 p-3">
                  <h3 className="text-xs font-semibold uppercase text-emerald-900">Edit Marker</h3>
                  <p className="mt-1 text-sm text-emerald-900/75">Select a marker first, then open Edit Marker.</p>
                </section>
              ) : null}

              {sidebarPanel === "EDIT" && canEdit && selectedMarker && !fieldMode ? (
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

              {sidebarPanel === "REVISION" && canAdmin && !fieldMode ? (
                <button
                  className="w-full rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
                  onClick={() => void deletePlanWorkspace()}
                  type="button"
                >
                  Delete Plan
                </button>
              ) : null}
            </div>
            {fieldMode && isMobileViewport && selectedMarker ? (
              <div className="border-t border-emerald-900/10 bg-white/95 p-2">
                <div className="grid grid-cols-3 gap-2">
                  <button
                    className="rounded-md bg-emerald-700 px-2 py-2 text-xs font-semibold text-white disabled:bg-emerald-300"
                    disabled={!nextOpenTask || (nextOpenTask ? completingTaskId === nextOpenTask.id : false)}
                    onClick={() => (nextOpenTask ? void completeTaskFromWorkspace(nextOpenTask.id) : undefined)}
                    type="button"
                  >
                    {nextOpenTask ? "Complete" : "Done"}
                  </button>
                  <button
                    className="rounded-md border border-emerald-700 bg-white px-2 py-2 text-xs font-medium text-emerald-800"
                    onClick={() => jumpToSection("note")}
                    type="button"
                  >
                    Log Note
                  </button>
                  <button
                    className="rounded-md border border-emerald-700 bg-white px-2 py-2 text-xs font-medium text-emerald-800"
                    onClick={() => jumpToSection("timeline")}
                    type="button"
                  >
                    Timeline
                  </button>
                </div>
              </div>
            ) : null}
            </>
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
