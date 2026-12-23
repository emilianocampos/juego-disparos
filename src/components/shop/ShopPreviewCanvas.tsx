'use client';

import { useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import {
  CharacterLegMesh,
  CharacterUpperBodyMesh,
} from '@/game/scene/SkinModels';
import { OCTAGON_ROTATION_OFFSET } from '@/game/math/arenaGeometry';

export function ShopPreviewCanvas({
  skinId,
  hatId,
  accentColor,
}: {
  skinId: string;
  hatId: string;
  accentColor: string;
}) {
  const dragRef = useRef<{ active: boolean; lastX: number }>({
    active: false,
    lastX: 0,
  });
  const offsetRef = useRef(0);

  return (
    <div
      className="relative h-72 sm:h-80 w-full cursor-grab active:cursor-grabbing select-none overflow-hidden rounded-2xl border border-cyan-400/25 bg-gradient-to-b from-[#131d38] via-[#0b1122] to-[#070b16]"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        dragRef.current = { active: true, lastX: e.clientX };
      }}
      onPointerMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.lastX;
        dragRef.current.lastX = e.clientX;
        offsetRef.current += dx * 0.012;
      }}
      onPointerUp={() => {
        dragRef.current.active = false;
      }}
      onPointerCancel={() => {
        dragRef.current.active = false;
      }}
    >
      <Canvas
        dpr={[1, 2]}
        camera={{ fov: 36, near: 0.1, far: 40, position: [0, 0.55, 3.85] }}
      >
        <ambientLight intensity={1.45} color="#f8fafc" />
        <directionalLight position={[4, 6, 5]} intensity={2.4} color="#ffffff" />
        <directionalLight position={[-4, 3, -3]} intensity={1.1} color="#93c5fd" />
        <PreviewSceneBridge
          skinId={skinId}
          hatId={hatId}
          accentColor={accentColor}
          dragRef={dragRef}
          offsetRef={offsetRef}
        />
      </Canvas>
      <div className="pointer-events-none absolute bottom-2.5 inset-x-0 text-center">
        <span className="rounded-full border border-white/10 bg-slate-950/75 px-3 py-1 text-[10px] font-semibold text-slate-300 backdrop-blur-sm">
          Arrastrá para girar 360° (frente y espalda)
        </span>
      </div>
    </div>
  );
}

function PreviewSceneBridge({
  skinId,
  hatId,
  accentColor,
  dragRef,
  offsetRef,
}: {
  skinId: string;
  hatId: string;
  accentColor: string;
  dragRef: React.RefObject<{ active: boolean; lastX: number }>;
  offsetRef: React.RefObject<number>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const autoAngleRef = useRef(-Math.PI * 0.5);

  useFrame((_, rawDelta) => {
    const dt = Math.min(rawDelta, 0.05);
    if (!dragRef.current?.active) {
      autoAngleRef.current += dt * 0.85;
    }
    if (groupRef.current) {
      groupRef.current.rotation.y = autoAngleRef.current + (offsetRef.current ?? 0);
    }
  });

  return (
    <group position={[0, -0.82, 0]}>
      <mesh position={[0, -0.08, 0]} rotation={[0, OCTAGON_ROTATION_OFFSET, 0]}>
        <cylinderGeometry args={[0.92, 1.05, 0.16, 8]} />
        <meshStandardMaterial color="#0f172a" roughness={0.35} metalness={0.6} />
      </mesh>
      <mesh position={[0, 0.005, 0]} rotation={[-Math.PI / 2, 0, OCTAGON_ROTATION_OFFSET]}>
        <ringGeometry args={[0.76, 0.9, 8]} />
        <meshBasicMaterial color={accentColor} toneMapped={false} />
      </mesh>

      <group ref={groupRef} scale={1.12}>
        <group position={[0, 0.58, -0.14]}>
          <CharacterLegMesh skinId={skinId} side="left" />
        </group>
        <group position={[0, 0.58, 0.14]}>
          <CharacterLegMesh skinId={skinId} side="right" />
        </group>
        <group>
          <CharacterUpperBodyMesh
            skinId={skinId}
            hatId={hatId}
            playerColor={accentColor}
          />
          <group position={[0.52, 0.92, 0.08]}>
            <mesh position={[-0.04, -0.1, 0]} rotation={[0, 0, -0.2]}>
              <boxGeometry args={[0.1, 0.18, 0.07]} />
              <meshStandardMaterial color="#0f172a" roughness={0.5} metalness={0.7} />
            </mesh>
            <mesh position={[0.1, 0.01, 0]}>
              <boxGeometry args={[0.38, 0.11, 0.08]} />
              <meshStandardMaterial color="#1e293b" roughness={0.3} metalness={0.85} />
            </mesh>
            <mesh position={[0.1, 0.07, 0]}>
              <boxGeometry args={[0.3, 0.025, 0.04]} />
              <meshBasicMaterial color={accentColor} toneMapped={false} />
            </mesh>
            <mesh position={[0.3, 0.01, 0]}>
              <sphereGeometry args={[0.055, 8, 8]} />
              <meshBasicMaterial color={accentColor} toneMapped={false} />
            </mesh>
          </group>
        </group>
      </group>
    </group>
  );
}
