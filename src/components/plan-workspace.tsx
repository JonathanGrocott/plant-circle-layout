"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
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

const markerStates = ["PROPOSED", "APPROVED", "INSTALLED", "NEEDS_ATTENTION", "ARCHIVED"] as const;

export function PlanWorkspace({ planId, modelUrl, revisions, canEdit, canPublish }: PlanWorkspaceProps) {
  const router = useRouter();
  const { enqueueMutation, flushQueue, queuedCount } = useOfflineSync();

  const [selectedRevisionId, setSelectedRevisionId] = useState(revisions[0]?.id ?? "");
  const [species, setSpecies] = useState("");
  const [notes, setNotes] = useState("");
  const [placeMode, setPlaceMode] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string>("");
  const [shareUrl, setShareUrl] = useState<string>("");

  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);
  const [editSpecies, setEditSpecies] = useState("");
  const [editPotSize, setEditPotSize] = useState("");
  const [editLightNeeds, setEditLightNeeds] = useState("");
  const [editNotes, setEditNotes] = useState("");
  const [editCadenceDays, setEditCadenceDays] = useState("");
  const [editStatus, setEditStatus] = useState<(typeof markerStates)[number]>("PROPOSED");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [savingMarker, setSavingMarker] = useState(false);

  const selectedRevision = useMemo(
    () => revisions.find((revision) => revision.id === selectedRevisionId) ?? revisions[0],
    [revisions, selectedRevisionId],
  );

  const selectedMarker = useMemo(
    () => selectedRevision?.markers.find((marker) => marker.id === selectedMarkerId) ?? null,
    [selectedRevision, selectedMarkerId],
  );

  useEffect(() => {
    const firstMarker = selectedRevision?.markers[0]?.id ?? null;
    setSelectedMarkerId(firstMarker);
  }, [selectedRevision]);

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

    const payload = {
      revisionId: selectedRevision.id,
      species: species.trim(),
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

      setStatusMessage("Marker created.");
      setPlaceMode(false);
      setSpecies("");
      setNotes("");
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
      setStatusMessage(body?.error ?? "Failed to delete plan");
      return;
    }

    router.push("/app");
    router.refresh();
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
      <div className="space-y-4">
        <PlanViewer
          modelUrl={modelUrl}
          markers={(selectedRevision?.markers ?? []).map((marker) => ({
            id: marker.id,
            species: marker.species,
            status: marker.status,
            position: marker.position,
            photoUrl: marker.photos[0] ?? null,
          }))}
          placeMode={placeMode}
          onPickSurface={createMarker}
          selectedMarkerId={selectedMarkerId ?? undefined}
          onSelectMarker={setSelectedMarkerId}
        />

        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-900/20 bg-white px-4 py-3">
          {canEdit ? (
            <button
              className="rounded-md bg-emerald-700 px-3 py-2 text-sm font-medium text-white"
              onClick={() => setPlaceMode((prev) => !prev)}
              type="button"
            >
              {placeMode ? "Cancel Placement" : "Place Marker"}
            </button>
          ) : null}

          {canEdit ? (
            <button
              className="rounded-md border border-emerald-700 px-3 py-2 text-sm font-medium text-emerald-800"
              onClick={createRevision}
              type="button"
            >
              Duplicate Revision
            </button>
          ) : null}

          {canEdit ? (
            <button
              className="rounded-md border border-red-300 bg-red-50 px-3 py-2 text-sm font-medium text-red-700"
              onClick={() => void deletePlanWorkspace()}
              type="button"
            >
              Delete Plan
            </button>
          ) : null}

          {canPublish ? (
            <button
              className="rounded-md border border-emerald-700 px-3 py-2 text-sm font-medium text-emerald-800"
              onClick={publishShareLink}
              type="button"
            >
              Publish + Share
            </button>
          ) : null}

          <button
            className="rounded-md border border-orange-500 px-3 py-2 text-sm font-medium text-orange-700"
            onClick={() => void flushQueue()}
            type="button"
          >
            Sync Queue ({queuedCount})
          </button>

          {statusMessage ? <span className="text-sm text-emerald-900/70">{statusMessage}</span> : null}
        </div>
      </div>

      <aside className="space-y-4">
        <section className="rounded-xl border border-emerald-900/20 bg-white p-4">
          <h3 className="text-sm font-semibold uppercase text-emerald-900">Revision</h3>
          <select
            className="mt-2 w-full rounded-md border border-emerald-900/20 px-3 py-2"
            value={selectedRevision?.id ?? ""}
            onChange={(event) => setSelectedRevisionId(event.target.value)}
          >
            {revisions.map((revision) => (
              <option key={revision.id} value={revision.id}>
                Rev {revision.revisionNo} ({revision.status})
              </option>
            ))}
          </select>
          {shareUrl ? (
            <p className="mt-3 break-all text-xs text-emerald-800">
              Share URL: <a href={shareUrl}>{shareUrl}</a>
            </p>
          ) : null}
        </section>

        {canEdit ? (
          <section className="rounded-xl border border-emerald-900/20 bg-white p-4">
            <h3 className="text-sm font-semibold uppercase text-emerald-900">New Marker</h3>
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
              <textarea
                className="w-full rounded-md border border-emerald-900/20 px-3 py-2 text-sm"
                placeholder="Notes"
                rows={3}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
              />
              <p className="text-xs text-emerald-900/70">
                Placement mode lets you click the model and create a new marker at that exact spot.
              </p>
            </div>
          </section>
        ) : null}

        <section className="rounded-xl border border-emerald-900/20 bg-white p-4">
          <h3 className="text-sm font-semibold uppercase text-emerald-900">
            Markers ({selectedRevision?.markers.length ?? 0})
          </h3>
          <div className="mt-2 max-h-[240px] space-y-2 overflow-auto pr-1">
            {selectedRevision?.markers.map((marker) => (
              <button
                key={marker.id}
                className={`w-full rounded-md border p-2 text-left text-sm ${
                  selectedMarkerId === marker.id
                    ? "border-emerald-600 bg-emerald-50"
                    : "border-emerald-900/10 bg-white"
                }`}
                onClick={() => setSelectedMarkerId(marker.id)}
                type="button"
              >
                <p className="font-medium text-emerald-950">{marker.species}</p>
                <p className="text-xs text-emerald-900/70">{marker.notes ?? "No notes"}</p>
                <p className="text-xs text-emerald-900/70">Status: {marker.status}</p>
              </button>
            ))}
          </div>
        </section>

        {canEdit && selectedMarker ? (
          <section className="rounded-xl border border-emerald-900/20 bg-white p-4">
            <h3 className="text-sm font-semibold uppercase text-emerald-900">Edit Selected Marker</h3>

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
              <div className="mt-2 flex items-center gap-2">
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
          </section>
        ) : null}
      </aside>
    </div>
  );
}
