'use client';

import { Suspense, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { EffectComposer, Bloom } from '@react-three/postprocessing';
import { Physics, RigidBody, CylinderCollider, type RapierRigidBody } from '@react-three/rapier';
import * as THREE from 'three';
import { OctagonCage } from '@/game/scene/OctagonCage';
import { OctagonFloor } from '@/game/scene/OctagonFloor';
import { PlayerAvatar } from '@/game/scene/PlayerAvatar';
import { PowerUpOrbs } from '@/game/scene/PowerUpOrbs';
import { ExplosionSystem } from '@/game/scene/ExplosionSystem';
import { CameraRig } from '@/game/scene/CameraRig';
import { EnvironmentSky } from '@/game/scene/EnvironmentSky';
import { useGameStore, type ArenaPlayer } from '@/game/store/useGameStore';
import { useSettingsStore } from '@/game/store/useSettingsStore';
import { GAME_CONSTANTS } from '@/game/constants';
import { getActiveRadiusForRound } from '@/game/math/arenaGeometry';
import { clampPointToOctagon, isPointInsideOctagon } from '@/game/math/raycast';

interface ArenaCanvasProps {
  onFireShot?: () => void;
  onPlayerFall?: () => void;
}

const aimPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.85);
const aimIntersect = new THREE.Vector3();

/**
 * Kinematic collider following a living player so stepping/walking over
 * dead ragdolls on the floor physically kicks and moves their limbs!
 */
function LivingPlayerCollider({ player }: { player: ArenaPlayer }) {
  const bodyRef = useRef<RapierRigidBody>(null);

  useFrame(() => {
    if (!bodyRef.current) return;
    bodyRef.current.setNextKinematicTranslation({
      x: player.x,
      y: 0.72,
      z: player.z,
    });
  });

  return (
    <RigidBody
      ref={bodyRef}
      type="kinematicPosition"
      position={[player.x, 0.72, player.z]}
      colliders={false}
    >
      <CylinderCollider args={[0.72, 0.42]} />
    </RigidBody>
  );
}

/**
 * Automatic FPS monitor: when quality is 'auto', downgrades to 'medium' or 'low'
 * if sustained FPS drops below 42 fps on mobile hardware.
 */
function AdaptivePerformanceMonitor({
  onQualityChange,
}: {
  onQualityChange: (q: 'low' | 'medium' | 'high') => void;
}) {
  const framesRef = useRef(0);
  const accTimeRef = useRef(0);
  const currentRef = useRef<'low' | 'medium' | 'high'>('high');

  useFrame((_, rawDelta) => {
    const setting = useSettingsStore.getState().quality;
    if (setting !== 'auto') return;

    framesRef.current += 1;
    accTimeRef.current += rawDelta;

    if (accTimeRef.current >= 2.5) {
      const fps = framesRef.current / accTimeRef.current;
      framesRef.current = 0;
      accTimeRef.current = 0;

      let next = currentRef.current;
      if (fps < 32) {
        next = 'low';
      } else if (fps < 46 && currentRef.current === 'high') {
        next = 'medium';
      } else if (fps > 55 && currentRef.current === 'low') {
        next = 'medium';
      }

      if (next !== currentRef.current) {
        currentRef.current = next;
        onQualityChange(next);
      }
    }
  });

  return null;
}

function LocalMovementController({ onPlayerFall }: { onPlayerFall?: () => void }) {
  const keysRef = useRef<Set<string>>(new Set());
  const fallTriggeredRoundRef = useRef<number>(-1);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      keysRef.current.add(e.code);
    }
    function onKeyUp(e: KeyboardEvent) {
      keysRef.current.delete(e.code);
    }
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, []);

  useFrame((rootState, rawDelta) => {
    const state = useGameStore.getState();
    const me = state.players[state.localPlayerId];
    if (!me || !me.alive || me.locked) return;
    if (state.phase !== 'show' && state.phase !== 'hide') return;

    const dt = Math.min(rawDelta, 0.05);
    const keys = keysRef.current;

    let mx = state.moveVector.x;
    let mz = state.moveVector.z;

    if (keys.has('KeyW') || keys.has('ArrowUp')) mz -= 1;
    if (keys.has('KeyS') || keys.has('ArrowDown')) mz += 1;
    if (keys.has('KeyA') || keys.has('ArrowLeft')) mx -= 1;
    if (keys.has('KeyD') || keys.has('ArrowRight')) mx += 1;

    const mag = Math.hypot(mx, mz);
    if (mag > 0.05) {
      const norm = Math.min(1, mag);
      const speedMult = me.activeBuff === 'overcharge' ? 1.45 : 1;
      const speed =
        GAME_CONSTANTS.PLAYER_SPEED * speedMult * (state.phase === 'show' ? 0.55 : 1);
      // Clamp only to outer cage wall so players can actually fall off missing floor rings!
      const next = clampPointToOctagon(
        me.x + (mx / mag) * norm * speed * dt,
        me.z + (mz / mag) * norm * speed * dt,
        GAME_CONSTANTS.ARENA_OUTER_RADIUS,
        0.72
      );
      state.updateLocalPosition(next.x, next.z);

      // Check if player stepped off the intact floor into the abyss (only possible once outer rings start dropping on Round 2+)!
      if (state.roundNumber > 1 && fallTriggeredRoundRef.current !== state.roundNumber) {
        const activeR = getActiveRadiusForRound(state.roundNumber);
        if (!isPointInsideOctagon(next.x, next.z, activeR + 0.05)) {
          fallTriggeredRoundRef.current = state.roundNumber;
          const uid = state.localPlayerId;
          queueMicrotask(() => {
            useGameStore.getState().eliminateByFall(uid);
            onPlayerFall?.();
          });
          return;
        }
      }
    }

    // Desktop mouse aiming via raycast onto y=0.85 plane
    if (rootState.pointer.x !== 0 || rootState.pointer.y !== 0) {
      rootState.raycaster.setFromCamera(rootState.pointer, rootState.camera);
      if (rootState.raycaster.ray.intersectPlane(aimPlane, aimIntersect)) {
        const angle = Math.atan2(aimIntersect.z - me.z, aimIntersect.x - me.x);
        state.setLocalAimAngle(angle);
      }
    }
  });

  return null;
}

function ArenaSceneContent({
  effectiveQuality,
  isMobile,
  onAutoQualityChange,
  onPlayerFall,
}: {
  effectiveQuality: 'low' | 'medium' | 'high';
  isMobile: boolean;
  onAutoQualityChange: (q: 'low' | 'medium' | 'high') => void;
  onPlayerFall?: () => void;
}) {
  const seed = useGameStore((s) => s.seed);
  const roundNumber = useGameStore((s) => s.roundNumber);
  const phase = useGameStore((s) => s.phase);
  const localPlayerId = useGameStore((s) => s.localPlayerId);
  const players = useGameStore((s) => s.players);
  const powerUps = useGameStore((s) => s.powerUps);
  const ghosts = useGameStore((s) => s.ghosts);
  const eliminations = useGameStore((s) => s.eliminations);
  const lastResolution = useGameStore((s) => s.lastResolution);
  const slowMoActive = useGameStore((s) => s.slowMoActive);
  const bloomEnabled = useSettingsStore((s) => s.bloomEnabled);

  const livingPlayers = Object.values(players).filter((p) => p.alive);
  const localPlayer = players[localPlayerId];
  const localHasRadar = Boolean(localPlayer?.alive && localPlayer?.activeBuff === 'radar');
  const shieldBrokenSet = new Set(lastResolution?.shieldBrokenIds ?? []);
  const collectedOrbSet = new Set(
    (lastResolution?.collectedPowerUps ?? []).map((c) => c.powerUpId)
  );

  return (
    <>
      <EnvironmentSky isMobile={isMobile} quality={effectiveQuality} />
      <CameraRig />
      <LocalMovementController onPlayerFall={onPlayerFall} />
      <AdaptivePerformanceMonitor onQualityChange={onAutoQualityChange} />

      <OctagonCage />

      <Suspense fallback={null}>
        <Physics gravity={[0, -18, 0]} timeStep={slowMoActive ? 1 / 140 : 'vary'}>
          <OctagonFloor seed={seed} roundNumber={roundNumber} />
          <ExplosionSystem eliminations={eliminations} />
          {/* Kinematic colliders for living players so walking over dead ragdolls kicks them! */}
          {livingPlayers.map((p) => (
            <LivingPlayerCollider key={`col-${p.id}`} player={p} />
          ))}
        </Physics>
      </Suspense>

      <PowerUpOrbs
        powerUps={powerUps}
        phase={phase}
        collectedIds={phase === 'reveal' ? collectedOrbSet : new Set()}
      />

      {Object.values(players).map((player) => (
        <PlayerAvatar
          key={player.id}
          player={player}
          isLocal={player.id === localPlayerId}
          phase={phase}
          ghost={ghosts[player.id]}
          localHasRadar={localHasRadar}
          shieldWasBroken={shieldBrokenSet.has(player.id)}
        />
      ))}

      {bloomEnabled && effectiveQuality !== 'low' && (!isMobile || effectiveQuality === 'high') && (
        <EffectComposer multisampling={0}>
          <Bloom
            intensity={0.7}
            luminanceThreshold={0.9}
            luminanceSmoothing={0.25}
            mipmapBlur
          />
        </EffectComposer>
      )}
    </>
  );
}

export function ArenaCanvas({ onFireShot, onPlayerFall }: ArenaCanvasProps) {
  const qualitySetting = useSettingsStore((s) => s.quality);
  const [isMobile, setIsMobile] = useState(false);
  const [autoQuality, setAutoQuality] = useState<'low' | 'medium' | 'high'>('high');

  useEffect(() => {
    const checkMobile = () => {
      const mobile =
        window.matchMedia('(pointer: coarse)').matches ||
        navigator.maxTouchPoints > 0 ||
        window.innerWidth < 900;
      setIsMobile(mobile);
      if (mobile) {
        setAutoQuality('medium');
      }
    };
    checkMobile();
    window.addEventListener('resize', checkMobile);
    return () => window.removeEventListener('resize', checkMobile);
  }, []);

  const effectiveQuality = qualitySetting === 'auto' ? autoQuality : qualitySetting;
  const maxDpr = isMobile
    ? effectiveQuality === 'low'
      ? 1
      : 1.25
    : effectiveQuality === 'low'
      ? 1
      : effectiveQuality === 'medium'
        ? 1.5
        : 2;

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.code === 'Space') {
        e.preventDefault();
        onFireShot?.();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onFireShot]);

  return (
    <div
      className="relative h-full w-full game-canvas-lock"
      onPointerDown={(e) => {
        // Only desktop mouse left-click fires directly; mobile uses the dedicated DISPARAR button!
        if (e.pointerType === 'mouse' && e.button === 0) {
          onFireShot?.();
        }
      }}
    >
      <Canvas
        shadows={effectiveQuality !== 'low'}
        dpr={[1, maxDpr]}
        camera={{ fov: 44, near: 0.5, far: 340, position: [0, 44, 38] }}
        gl={{
          antialias: effectiveQuality === 'high' && !isMobile,
          powerPreference: 'high-performance',
          stencil: false,
        }}
      >
        <ArenaSceneContent
          effectiveQuality={effectiveQuality}
          isMobile={isMobile}
          onAutoQualityChange={setAutoQuality}
          onPlayerFall={onPlayerFall}
        />
      </Canvas>
    </div>
  );
}
