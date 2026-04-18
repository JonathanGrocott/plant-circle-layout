"use client";

import { Suspense, useMemo, useState } from "react";
import { Canvas, ThreeEvent } from "@react-three/fiber";
import { Bounds, Html, OrbitControls, useGLTF, useProgress } from "@react-three/drei";
import { Vector3 } from "three";
import type { Vec3 } from "@/lib/contracts";

type MarkerView = {
  id: string;
  species: string;
  status: string;
  position: Vec3;
  photoUrl?: string | null;
  potSize?: string | null;
  lightNeeds?: string | null;
  wateringCadenceDays?: number | null;
  notes?: string | null;
  careState?: "DUE" | "OPEN" | "CLEAR" | null;
  openTaskCount?: number;
  overdueTaskCount?: number;
  nextDueAt?: string | null;
  lastCompletedAt?: string | null;
};

type PlanViewerProps = {
  modelUrl: string;
  markers: MarkerView[];
  showGrid?: boolean;
  onToggleGrid?: () => void;
  placeMode?: boolean;
  onPickSurface?: (position: Vec3, normal: Vec3) => void;
  selectedMarkerId?: string;
  onSelectMarker?: (markerId: string) => void;
  shareToken?: string;
  className?: string;
};

function LoadedModel({
  modelUrl,
  placeMode,
  onPickSurface,
  markers,
  onSelectMarker,
}: {
  modelUrl: string;
  placeMode: boolean;
  onPickSurface?: (position: Vec3, normal: Vec3) => void;
  markers: MarkerView[];
  onSelectMarker?: (markerId: string) => void;
}) {
  const gltf = useGLTF(modelUrl);
  const sourceScene = gltf.scene ?? gltf.scenes?.[0] ?? null;
  const scene = useMemo(() => (sourceScene ? sourceScene.clone(true) : null), [sourceScene]);

  if (!scene) {
    return (
      <Html center>
        <div className="rounded-md bg-amber-50/95 px-3 py-2 text-xs text-amber-800 shadow">
          This model has no renderable scene nodes.
        </div>
      </Html>
    );
  }

  return (
    <primitive
      object={scene}
      onPointerDown={(event: ThreeEvent<PointerEvent>) => {
        if (!placeMode || !onPickSurface) {
          return;
        }

        event.stopPropagation();
        const point = event.point;
        const normal = event.face?.normal.clone() ?? new Vector3(0, 1, 0);
        normal.transformDirection(event.object.matrixWorld);

        onPickSurface(
          [point.x, point.y, point.z],
          [Number(normal.x.toFixed(4)), Number(normal.y.toFixed(4)), Number(normal.z.toFixed(4))],
        );
      }}
      onClick={(event: ThreeEvent<MouseEvent>) => {
        if (placeMode || !onSelectMarker || markers.length === 0) {
          return;
        }

        let nearestMarkerId: string | null = null;
        let nearestDistanceSq = Number.POSITIVE_INFINITY;
        const [hx, hy, hz] = [event.point.x, event.point.y, event.point.z];

        for (const marker of markers) {
          const [mx, my, mz] = marker.position;
          const dx = mx - hx;
          const dy = my - hy;
          const dz = mz - hz;
          const distanceSq = dx * dx + dy * dy + dz * dz;
          if (distanceSq < nearestDistanceSq) {
            nearestDistanceSq = distanceSq;
            nearestMarkerId = marker.id;
          }
        }

        // Fallback hit radius when model geometry captures the click before marker mesh does.
        if (nearestMarkerId && nearestDistanceSq <= 0.85 * 0.85) {
          event.stopPropagation();
          onSelectMarker(nearestMarkerId);
        }
      }}
    />
  );
}

function formatDateTime(value?: string | null) {
  if (!value) {
    return "Not scheduled";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return date.toLocaleString();
}

function Marker({
  marker,
  selected,
  onSelect,
}: {
  marker: MarkerView;
  selected: boolean;
  onSelect?: (markerId: string) => void;
}) {
  const [hovered, setHovered] = useState(false);
  const [hideImage, setHideImage] = useState(false);
  const showDetailCard = hovered || selected;
  const compactLabel = marker.species.length > 14 ? `${marker.species.slice(0, 14)}...` : marker.species;
  const markerColor = (() => {
    if (marker.careState === "DUE") {
      return "#dc2626";
    }
    if (marker.careState === "OPEN") {
      return "#f97316";
    }
    if (marker.careState === "CLEAR") {
      return "#22c55e";
    }
    return marker.status === "INSTALLED" ? "#22c55e" : "#f97316";
  })();
  const selectMarker = (event: ThreeEvent<PointerEvent> | ThreeEvent<MouseEvent>) => {
    event.stopPropagation();
    onSelect?.(marker.id);
  };

  return (
    <group position={marker.position}>
      <mesh
        // Keep the visual marker compact while using a larger invisible hit area for easier selection.
        onClick={selectMarker}
        onPointerDown={selectMarker}
      >
        <sphereGeometry args={[selected ? 0.11 : 0.08, 20, 20]} />
        <meshStandardMaterial
          color={markerColor}
          emissive={selected ? "#1d4ed8" : "#000000"}
          emissiveIntensity={selected ? 0.6 : 0}
        />
      </mesh>

      <mesh
        onPointerOver={(event: ThreeEvent<PointerEvent>) => {
          event.stopPropagation();
          setHovered(true);
        }}
        onPointerOut={(event: ThreeEvent<PointerEvent>) => {
          event.stopPropagation();
          setHovered(false);
        }}
        onPointerDown={selectMarker}
        onClick={selectMarker}
      >
        <sphereGeometry args={[selected ? 0.42 : 0.34, 18, 18]} />
        <meshBasicMaterial transparent opacity={0} depthWrite={false} />
      </mesh>

      <Html distanceFactor={8} position={[0, 0.16, 0]} zIndexRange={[5, 0]}>
        <button
          className="max-w-[120px] truncate rounded bg-black/70 px-2 py-1 text-[10px] text-white"
          onClick={(event) => {
            event.stopPropagation();
            onSelect?.(marker.id);
          }}
          type="button"
        >
          {compactLabel}
        </button>
      </Html>

      {showDetailCard ? (
        <Html distanceFactor={6} position={[0, 0.58, 0]} center zIndexRange={[6, 0]}>
          <div className="pointer-events-none w-[220px] rounded-lg border border-emerald-900/15 bg-white/95 p-2 text-xs text-emerald-950 shadow-lg">
            {marker.photoUrl && !hideImage ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element -- Next/Image is not supported inside Html overlays in the Three.js canvas. */}
                <img
                  alt={marker.species}
                  className="mb-2 h-24 w-full rounded-md object-cover"
                  crossOrigin="anonymous"
                  loading="lazy"
                  onError={() => setHideImage(true)}
                  src={marker.photoUrl}
                />
              </>
            ) : null}
            <p className="font-semibold text-emerald-950">{marker.species}</p>
            <p className="text-emerald-900/70">Status: {marker.status}</p>
            {marker.lightNeeds ? <p className="text-emerald-900/70">Light: {marker.lightNeeds}</p> : null}
            {marker.wateringCadenceDays ? (
              <p className="text-emerald-900/70">Water cadence: every {marker.wateringCadenceDays} day(s)</p>
            ) : null}
            <p className="text-emerald-900/70">Next due: {formatDateTime(marker.nextDueAt)}</p>
            <p className="text-emerald-900/70">Last cared: {formatDateTime(marker.lastCompletedAt)}</p>
            {(marker.openTaskCount ?? 0) > 0 ? (
              <p className="text-amber-700">Open tasks: {marker.openTaskCount}</p>
            ) : null}
            {(marker.overdueTaskCount ?? 0) > 0 ? (
              <p className="font-medium text-red-700">Overdue now: {marker.overdueTaskCount}</p>
            ) : null}
            {marker.notes ? <p className="mt-1 line-clamp-3 text-emerald-900/80">{marker.notes}</p> : null}
          </div>
        </Html>
      ) : null}
    </group>
  );
}

function ViewerStatusOverlay() {
  const { active, progress, errors } = useProgress();

  if (errors.length > 0) {
    return (
      <Html center zIndexRange={[8, 0]}>
        <div className="rounded-md bg-red-50/95 px-3 py-2 text-xs text-red-700 shadow">
          Unable to load this model. Re-upload the file and try again.
        </div>
      </Html>
    );
  }

  if (!active) {
    return null;
  }

  return (
    <Html center zIndexRange={[8, 0]}>
      <div className="rounded-md bg-white/90 px-3 py-2 text-xs text-emerald-900 shadow">
        Loading 3D model... {Math.round(progress)}%
      </div>
    </Html>
  );
}

export function PlanViewer({
  modelUrl,
  markers,
  showGrid: controlledShowGrid,
  onToggleGrid,
  placeMode = false,
  onPickSurface,
  selectedMarkerId,
  onSelectMarker,
  shareToken,
  className,
}: PlanViewerProps) {
  const [internalShowGrid, setInternalShowGrid] = useState(true);
  const showGrid = controlledShowGrid ?? internalShowGrid;
  const toggleGrid = onToggleGrid ?? (() => setInternalShowGrid((value) => !value));
  const showCanvasGridToggle = !onToggleGrid;
  const resolvedUrl = shareToken
    ? `${modelUrl}${modelUrl.includes("?") ? "&" : "?"}shareToken=${encodeURIComponent(shareToken)}`
    : modelUrl;

  return (
    <div
      className={`plant-surface-card relative h-[60vh] min-h-[480px] w-full overflow-hidden rounded-2xl ${className ?? ""}`}
    >
      {showCanvasGridToggle ? (
        <div className="pointer-events-none absolute bottom-3 left-1/2 z-30 -translate-x-1/2">
          <button
            className="pointer-events-auto rounded-md border border-emerald-900/20 bg-white/95 px-3 py-1.5 text-xs font-medium text-emerald-900 shadow-sm backdrop-blur transition hover:bg-white"
            type="button"
            onClick={toggleGrid}
          >
            {showGrid ? "Hide Grid" : "Show Grid"}
          </button>
        </div>
      ) : null}
      <Canvas camera={{ position: [4, 4, 4], fov: 45 }} gl={{ alpha: true }} style={{ background: "transparent" }}>
        <ambientLight intensity={0.6} />
        <directionalLight position={[3, 4, 2]} intensity={1.2} />
        {showGrid ? <gridHelper args={[40, 40, "#14532d", "#86efac"]} /> : null}
        <OrbitControls
          makeDefault
          enablePan
          enableRotate
          enableZoom
          enableDamping
          dampingFactor={0.08}
          panSpeed={0.9}
          rotateSpeed={0.75}
          zoomSpeed={0.9}
        />

        <Suspense fallback={null}>
          <Bounds fit clip observe margin={1.2}>
            <LoadedModel
              modelUrl={resolvedUrl}
              placeMode={placeMode}
              onPickSurface={onPickSurface}
              markers={markers}
              onSelectMarker={onSelectMarker}
            />
            {markers.map((marker) => (
              <Marker
                key={marker.id}
                marker={marker}
                selected={selectedMarkerId === marker.id}
                onSelect={onSelectMarker}
              />
            ))}
          </Bounds>
        </Suspense>

        <ViewerStatusOverlay />
      </Canvas>
    </div>
  );
}
