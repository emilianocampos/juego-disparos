'use client';

import { create } from 'zustand';
import type { ActiveShotBuff, RoundResolution } from '@/game/math/raycast';
import type { ArenaPowerUp } from '@/game/powerups/powerUpTypes';
import { audioManager } from '@/game/audio/audioManager';

export type GamePhase =
  | 'waiting'
  | 'show'
  | 'hide'
  | 'reveal'
  | 'round_end'
  | 'game_end';

export interface ArenaPlayer {
  id: string;
  username: string;
  color: string;
  x: number;
  z: number;
  angle: number;
  alive: boolean;
  locked: boolean;
  isBot?: boolean;
  score: number;
  hasShield?: boolean;
  activeBuff?: ActiveShotBuff;
  skinId?: string;
  hatId?: string;
}

export interface GhostPose {
  x: number;
  z: number;
  angle: number;
}

export interface EliminationEvent {
  id: string;
  userId: string;
  x: number;
  z: number;
  color: string;
  seed: number;
  createdAtMs: number;
  cause?: 'laser' | 'fall';
}

/**
 * Mutable 60fps tracker updated directly by the Rapier falling ragdoll torso
 * so CameraRig can smoothly follow the falling character down the abyss without React re-renders.
 */
export const liveFallCameraTarget = {
  active: false,
  userId: '',
  startedAtMs: 0,
  x: 0,
  y: 0,
  z: 0,
};

interface GameState {
  mode: 'practice' | 'online';
  phase: GamePhase;
  roundNumber: number;
  seed: number;
  phaseEndsAtMs: number;
  clockOffsetMs: number;
  localPlayerId: string;
  players: Record<string, ArenaPlayer>;
  powerUps: ArenaPowerUp[];
  ghosts: Record<string, GhostPose>;
  eliminations: EliminationEvent[];
  lastResolution: RoundResolution | null;
  winnerId: string | null;
  isTie: boolean;
  cameraShake: number;
  slowMoActive: boolean;
  // Touch / keyboard input state
  moveVector: { x: number; z: number };
  setMoveVector: (x: number, z: number) => void;
  setLocalAimAngle: (angle: number) => void;
  updateLocalPosition: (x: number, z: number) => void;
  updateRemotePose: (userId: string, x: number, z: number, angle: number) => void;
  eliminateByFall: (userId: string, fallX?: number, fallZ?: number) => void;
  lockLocalShot: () => void;
  setPhase: (phase: GamePhase, phaseEndsAtMs: number) => void;
  setClockOffsetMs: (offsetMs: number) => void;
  setPlayers: (players: Record<string, ArenaPlayer>) => void;
  setPowerUps: (powerUps: ArenaPowerUp[]) => void;
  snapshotGhosts: () => void;
  applyResolution: (
    resolution: RoundResolution,
    revealedLocks: Array<{ userId: string; x: number; z: number; angle: number }>
  ) => void;
  triggerCameraShake: (amount: number) => void;
  decayCameraShake: (dt: number) => void;
  setSlowMoActive: (active: boolean) => void;
  initMatch: (params: {
    mode: 'practice' | 'online';
    localPlayerId: string;
    seed: number;
    players: Record<string, ArenaPlayer>;
    roundNumber?: number;
  }) => void;
  setMatchEnded: (winnerId: string | null, isTie: boolean) => void;
}

export const useGameStore = create<GameState>((set) => ({
  mode: 'practice',
  phase: 'waiting',
  roundNumber: 1,
  seed: 1337,
  phaseEndsAtMs: 0,
  clockOffsetMs: 0,
  localPlayerId: 'local-player',
  players: {},
  powerUps: [],
  ghosts: {},
  eliminations: [],
  lastResolution: null,
  winnerId: null,
  isTie: false,
  cameraShake: 0,
  slowMoActive: false,
  moveVector: { x: 0, z: 0 },

  setMoveVector: (x, z) => set({ moveVector: { x, z } }),

  setLocalAimAngle: (angle) =>
    set((state) => {
      const me = state.players[state.localPlayerId];
      if (!me || !me.alive || me.locked) return state;
      return {
        players: {
          ...state.players,
          [state.localPlayerId]: { ...me, angle },
        },
      };
    }),

  updateLocalPosition: (x, z) =>
    set((state) => {
      const me = state.players[state.localPlayerId];
      if (!me || !me.alive || me.locked) return state;
      return {
        players: {
          ...state.players,
          [state.localPlayerId]: { ...me, x, z },
        },
      };
    }),

  updateRemotePose: (userId, x, z, angle) =>
    set((state) => {
      if (state.phase !== 'show' || userId === state.localPlayerId) return state;
      const target = state.players[userId];
      if (!target || !target.alive) return state;
      return {
        players: {
          ...state.players,
          [userId]: { ...target, x, z, angle },
        },
      };
    }),

  eliminateByFall: (userId, fallX, fallZ) =>
    set((state) => {
      const target = state.players[userId];
      if (!target || !target.alive) return state;
      const fx = typeof fallX === 'number' && Number.isFinite(fallX) ? fallX : target.x;
      const fz = typeof fallZ === 'number' && Number.isFinite(fallZ) ? fallZ : target.z;
      audioManager.playTileDrop();
      audioManager.playExplosion({ x: fx, z: fz });
      const now = Date.now();
      liveFallCameraTarget.active = true;
      liveFallCameraTarget.userId = userId;
      liveFallCameraTarget.startedAtMs = now;
      liveFallCameraTarget.x = fx;
      liveFallCameraTarget.y = 0.85;
      liveFallCameraTarget.z = fz;
      return {
        players: {
          ...state.players,
          [userId]: { ...target, x: fx, z: fz, alive: false },
        },
        eliminations: [
          ...state.eliminations.slice(-32),
          {
            id: `fall-${state.roundNumber}-${userId}-${now}`,
            userId,
            x: fx,
            z: fz,
            color: target.color,
            seed: state.seed + (now % 997),
            createdAtMs: now,
            cause: 'fall',
          },
        ],
        cameraShake: 0.45,
      };
    }),

  lockLocalShot: () =>
    set((state) => {
      const me = state.players[state.localPlayerId];
      if (!me || !me.alive || me.locked || state.phase !== 'hide') return state;
      audioManager.playLockShot();
      return {
        players: {
          ...state.players,
          [state.localPlayerId]: { ...me, locked: true },
        },
      };
    }),

  setPhase: (phase, phaseEndsAtMs) => set({ phase, phaseEndsAtMs }),

  setClockOffsetMs: (clockOffsetMs) => set({ clockOffsetMs }),

  setPlayers: (players) => set({ players }),

  setPowerUps: (powerUps) => set({ powerUps }),

  snapshotGhosts: () =>
    set((state) => {
      const ghosts: Record<string, GhostPose> = {};
      for (const p of Object.values(state.players)) {
        if (p.alive) {
          ghosts[p.id] = { x: p.x, z: p.z, angle: p.angle };
        }
      }
      return { ghosts };
    }),

  applyResolution: (resolution, revealedLocks) =>
    set((state) => {
      const nextPlayers = { ...state.players };
      for (const lock of revealedLocks) {
        const existing = nextPlayers[lock.userId];
        if (existing) {
          nextPlayers[lock.userId] = {
            ...existing,
            x: lock.x,
            z: lock.z,
            angle: lock.angle,
            locked: true,
          };
        }
      }

      // Apply newly shot Shield immediately (shot-enhancing buffs activate at the start of the next round)
      for (const col of resolution.collectedPowerUps ?? []) {
        if (col.type === 'shield' && nextPlayers[col.userId]) {
          nextPlayers[col.userId] = { ...nextPlayers[col.userId], hasShield: true };
        }
      }

      // Consume broken shields ("al ser golpeado por un laser no se muera, le queda 1 ultima vida")
      for (const brokenId of resolution.shieldBrokenIds ?? []) {
        if (nextPlayers[brokenId]) {
          nextPlayers[brokenId] = {
            ...nextPlayers[brokenId],
            hasShield: false,
          };
        }
      }

      const newElims: EliminationEvent[] = [];
      const now = Date.now();
      for (const elimId of resolution.eliminatedIds) {
        if (nextPlayers[elimId]) {
          const victim = nextPlayers[elimId];
          nextPlayers[elimId] = {
            ...victim,
            alive: false,
            hasShield: false,
            activeBuff: null,
          };
          newElims.push({
            id: `${state.roundNumber}-${elimId}-${now}`,
            userId: elimId,
            x: victim.x,
            z: victim.z,
            color: victim.color,
            seed: state.seed + newElims.length * 97 + state.roundNumber * 31,
            createdAtMs: now,
          });
        }
      }

      return {
        players: nextPlayers,
        eliminations: [...state.eliminations.slice(-32), ...newElims],
        lastResolution: resolution,
        cameraShake:
          resolution.eliminatedIds.length > 0
            ? 0.85
            : (resolution.shieldBrokenIds?.length ?? 0) > 0
              ? 0.45
              : 0.15,
        slowMoActive: resolution.eliminatedIds.length > 0,
      };
    }),

  triggerCameraShake: (amount) =>
    set((s) => ({ cameraShake: Math.max(s.cameraShake, amount) })),

  decayCameraShake: (dt) =>
    set((s) => ({ cameraShake: Math.max(0, s.cameraShake - dt * 1.8) })),

  setSlowMoActive: (slowMoActive) => set({ slowMoActive }),

  initMatch: ({ mode, localPlayerId, seed, players, roundNumber = 1 }) => {
    liveFallCameraTarget.active = false;
    liveFallCameraTarget.userId = '';
    liveFallCameraTarget.startedAtMs = 0;
    return set({
      mode,
      localPlayerId,
      seed,
      players,
      powerUps: [],
      roundNumber,
      ghosts: {},
      eliminations: [],
      lastResolution: null,
      winnerId: null,
      isTie: false,
      cameraShake: 0,
      slowMoActive: false,
      phase: 'waiting',
    });
  },

  setMatchEnded: (winnerId, isTie) =>
    set({
      phase: 'game_end',
      winnerId,
      isTie,
      slowMoActive: false,
    }),
}));
