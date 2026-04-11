"use client";

import { Suspense, useMemo } from "react";
import { Canvas, ThreeEvent } from "@react-three/fiber";
import { Html, OrbitControls, useGLTF, useTexture } from "@react-three/drei";
import { Vector3 } from "three";
import type { Vec3 } from "@/lib/contracts";

type MarkerView = {
  id: string;
  species: string;
  status: string;
  position: Vec3;
  photoUrl?: string | null;
};

type PlanViewerProps = {
  modelUrl: string;
  markers: MarkerView[];
  placeMode?: boolean;
  onPickSurface?: (position: Vec3, normal: Vec3) => void;
  selectedMarkerId?: string;
  onSelectMarker?: (markerId: string) => void;
  shareToken?: string;
};

function LoadedModel({
  modelUrl,
  placeMode,
  onPickSurface,
}: {
  modelUrl: string;
  placeMode: boolean;
  onPickSurface?: (position: Vec3, normal: Vec3) => void;
}) {
  const gltf = useGLTF(modelUrl);
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);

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
    />
  );
}

function MarkerPhoto({ url }: { url: string }) {
  const texture = useTexture(url);
  return (
    <sprite position={[0, 0.45, 0]} scale={[0.6, 0.6, 0.6]}>
      <spriteMaterial map={texture} transparent depthWrite={false} />
    </sprite>
  );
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
  return (
    <group position={marker.position}>
      <mesh
        onClick={(event: ThreeEvent<MouseEvent>) => {
          event.stopPropagation();
          onSelect?.(marker.id);
        }}
      >
        <sphereGeometry args={[selected ? 0.11 : 0.08, 20, 20]} />
        <meshStandardMaterial
          color={marker.status === "INSTALLED" ? "#22c55e" : "#f97316"}
          emissive={selected ? "#1d4ed8" : "#000000"}
          emissiveIntensity={selected ? 0.6 : 0}
        />
      </mesh>
      {marker.photoUrl ? <MarkerPhoto url={marker.photoUrl} /> : null}
      <Html distanceFactor={8} position={[0, 0.15, 0]}>
        <div className="rounded bg-black/70 px-2 py-1 text-[10px] text-white">{marker.species}</div>
      </Html>
    </group>
  );
}

export function PlanViewer({
  modelUrl,
  markers,
  placeMode = false,
  onPickSurface,
  selectedMarkerId,
  onSelectMarker,
  shareToken,
}: PlanViewerProps) {
  const resolvedUrl = shareToken
    ? `${modelUrl}${modelUrl.includes("?") ? "&" : "?"}shareToken=${encodeURIComponent(shareToken)}`
    : modelUrl;

  return (
    <div className="h-[60vh] min-h-[480px] w-full overflow-hidden rounded-2xl border border-emerald-900/20 bg-gradient-to-b from-emerald-50 to-white">
      <Canvas camera={{ position: [4, 4, 4], fov: 45 }}>
        <ambientLight intensity={0.6} />
        <directionalLight position={[3, 4, 2]} intensity={1.2} />
        <gridHelper args={[40, 40, "#14532d", "#86efac"]} />

        <Suspense fallback={null}>
          <LoadedModel modelUrl={resolvedUrl} placeMode={placeMode} onPickSurface={onPickSurface} />
        </Suspense>

        {markers.map((marker) => (
          <Marker
            key={marker.id}
            marker={marker}
            selected={selectedMarkerId === marker.id}
            onSelect={onSelectMarker}
          />
        ))}

        <OrbitControls makeDefault enablePan enableRotate enableZoom />
      </Canvas>
    </div>
  );
}
