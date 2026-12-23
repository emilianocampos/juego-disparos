'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, RotateCcw, Trophy } from 'lucide-react';
import { ArenaCanvas } from '@/game/scene/ArenaCanvas';
import { GameHUD } from '@/components/hud/GameHUD';
import { TouchControls } from '@/components/hud/TouchControls';
import { TutorialTour, hasSeenTutorial } from '@/components/hud/TutorialTour';
import { RotateDeviceOverlay } from '@/components/hud/RotateDeviceOverlay';
import { useGameStore, type ArenaPlayer } from '@/game/store/useGameStore';
import { useSettingsStore } from '@/game/store/useSettingsStore';
import { GAME_CONSTANTS } from '@/game/constants';
import { generateSpawnPositions, getActiveRadiusForRound } from '@/game/math/arenaGeometry';
import { resolveRoundHits, type ActiveShotBuff } from '@/game/math/raycast';
import { generateRoundPowerUps } from '@/game/powerups/powerUpTypes';
import {
  createBotPlan,
  stepBotDuringHide,
  stepBotDuringShow,
  type BotSnapshot,
} from '@/game/bots/botController';

const PLAYER_COLORS = [
  '#00E5FF',
  '#FF2A6D',
  '#FACC15',
  '#A855F7',
  '#10B981',
  '#F97316',
  '#38BDF8',
  '#EC4899',
];

const BOT_SKINS = [
  'robot_default',
  'robot_chrome',
  'robot_crimson',
  'robot_emerald',
  'robot_gold',
];

export function PracticeArenaClient({ username }: { username: string }) {
  const [botCount, setBotCount] = useState(2); // total 3 players default
  const [tutorialReady, setTutorialReady] = useState(false);
  const [showTutorial, setShowTutorial] = useState(false);
  const phase = useGameStore((s) => s.phase);
  const winnerId = useGameStore((s) => s.winnerId);
  const isTie = useGameStore((s) => s.isTie);
  const players = useGameStore((s) => s.players);
  const equippedSkin = useSettingsStore((s) => s.equippedSkin);
  const equippedHat = useSettingsStore((s) => s.equippedHat);
  const setEquippedCosmetics = useSettingsStore((s) => s.setEquippedCosmetics);

  // Sync latest equipped skin & hat from wallet on mount
  useEffect(() => {
    fetch('/api/shop')
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.wallet?.equippedSkin && data?.wallet?.equippedHat) {
          setEquippedCosmetics(data.wallet.equippedSkin, data.wallet.equippedHat);
        }
      })
      .catch(() => {});
  }, [setEquippedCosmetics]);

  const botsRef = useRef<BotSnapshot[]>([]);
  const hideStartRef = useRef<number>(0);
  const earnedBuffsRef = useRef<Record<string, ActiveShotBuff>>({});

  const startRound = useCallback(
    (
      roundNumber: number,
      currentPlayers: Record<string, ArenaPlayer>,
      earnedBuffs: Record<string, ActiveShotBuff> = {}
    ) => {
      const aliveList = Object.values(currentPlayers).filter((p) => p.alive);
      const activeR = getActiveRadiusForRound(roundNumber);
      const roundSeed = Math.floor(Math.random() * 1_000_000_000);
      const spawns = generateSpawnPositions(aliveList.length, activeR, roundSeed);
      const powerUps = generateRoundPowerUps(roundNumber, activeR, roundSeed ^ 0x5a3c91);

      const updated: Record<string, ArenaPlayer> = { ...currentPlayers };
      aliveList.forEach((p, idx) => {
        updated[p.id] = {
          ...p,
          x: spawns[idx].x,
          z: spawns[idx].z,
          angle: spawns[idx].angle,
          locked: false,
          // Shield persists until broken; shot buffs activate for 1 round then clear
          hasShield: Boolean(p.hasShield),
          activeBuff: earnedBuffs[p.id] ?? null,
        };
      });

      earnedBuffsRef.current = {};

      botsRef.current = Object.values(updated)
        .filter((p) => p.isBot && p.alive)
        .map((b) =>
          createBotPlan(b.id, b.x, b.z, activeR, GAME_CONSTANTS.SHOW_PHASE_SECONDS)
        );

      useGameStore.setState({
        roundNumber,
        players: updated,
        powerUps,
        lastResolution: null,
        slowMoActive: false,
      });

      const showEnd = Date.now() + GAME_CONSTANTS.SHOW_PHASE_SECONDS * 1000;
      useGameStore.getState().setPhase('show', showEnd);
    },
    []
  );

  const startNewPracticeMatch = useCallback(
    (numBots: number) => {
      const total = Math.max(2, Math.min(8, numBots + 1));
      const seed = Math.floor(Math.random() * 1_000_000);
      const spawns = generateSpawnPositions(total, GAME_CONSTANTS.ARENA_OUTER_RADIUS, seed);
      const initialPlayers: Record<string, ArenaPlayer> = {};

      const currentCosmetics = useSettingsStore.getState();

      initialPlayers['local-player'] = {
        id: 'local-player',
        username,
        color: PLAYER_COLORS[0],
        x: spawns[0].x,
        z: spawns[0].z,
        angle: spawns[0].angle,
        alive: true,
        locked: false,
        isBot: false,
        score: 0,
        skinId: currentCosmetics.equippedSkin,
        hatId: currentCosmetics.equippedHat,
      };

      for (let i = 1; i < total; i++) {
        const botId = `bot-${i}`;
        initialPlayers[botId] = {
          id: botId,
          username: `Bot_${i}`,
          color: PLAYER_COLORS[i % PLAYER_COLORS.length],
          x: spawns[i].x,
          z: spawns[i].z,
          angle: spawns[i].angle,
          alive: true,
          locked: false,
          isBot: true,
          score: 0,
          skinId: BOT_SKINS[i % BOT_SKINS.length],
        };
      }

      useGameStore.getState().initMatch({
        mode: 'practice',
        localPlayerId: 'local-player',
        seed,
        players: initialPlayers,
        roundNumber: 1,
      });

      startRound(1, initialPlayers);
    },
    [startRound, username]
  );

  // Live-update local player's skin & hat if wallet sync finishes right after match init
  useEffect(() => {
    const state = useGameStore.getState();
    const me = state.players['local-player'];
    if (me) {
      useGameStore.setState({
        players: {
          ...state.players,
          'local-player': {
            ...me,
            skinId: equippedSkin,
            hatId: equippedHat,
          },
        },
      });
    }
  }, [equippedHat, equippedSkin]);
  useEffect(() => {
    if (hasSeenTutorial()) {
      setTutorialReady(true);
      setShowTutorial(false);
    } else {
      // Render initial arena preview in 'waiting' phase while tutorial runs
      const seed = 1337;
      const spawns = generateSpawnPositions(botCount + 1, GAME_CONSTANTS.ARENA_OUTER_RADIUS, seed);
      const previewPlayers: Record<string, ArenaPlayer> = {
        'local-player': {
          id: 'local-player',
          username,
          color: PLAYER_COLORS[0],
          x: spawns[0].x,
          z: spawns[0].z,
          angle: spawns[0].angle,
          alive: true,
          locked: false,
          isBot: false,
          score: 0,
        },
      };
      for (let i = 1; i <= botCount; i++) {
        previewPlayers[`bot-${i}`] = {
          id: `bot-${i}`,
          username: `Bot_${i}`,
          color: PLAYER_COLORS[i % PLAYER_COLORS.length],
          x: spawns[i].x,
          z: spawns[i].z,
          angle: spawns[i].angle,
          alive: true,
          locked: false,
          isBot: true,
          score: 0,
        };
      }
      useGameStore.getState().initMatch({
        mode: 'practice',
        localPlayerId: 'local-player',
        seed,
        players: previewPlayers,
        roundNumber: 1,
      });
      setShowTutorial(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Only start the match once tutorial has been completed or skipped (or already seen)
  useEffect(() => {
    if (!tutorialReady) return;
    startNewPracticeMatch(botCount);
  }, [botCount, startNewPracticeMatch, tutorialReady]);

  const handleTutorialComplete = useCallback(() => {
    setShowTutorial(false);
    setTutorialReady(true);
  }, []);

  // Main local phase state machine loop
  useEffect(() => {
    let lastTick = performance.now();

    const interval = setInterval(() => {
      const nowMs = Date.now();
      const perfNow = performance.now();
      const dt = Math.min(0.1, (perfNow - lastTick) / 1000);
      lastTick = perfNow;

      const state = useGameStore.getState();

      if (state.phase === 'show') {
        if (nowMs >= state.phaseEndsAtMs) {
          // Transition VISIBLE -> OCULTO: freeze last-seen ghosts and generate secret bot plans!
          state.snapshotGhosts();
          const activeR = getActiveRadiusForRound(state.roundNumber);
          botsRef.current = Object.values(state.players)
            .filter((p) => p.isBot && p.alive)
            .map((b) =>
              createBotPlan(b.id, b.x, b.z, activeR, GAME_CONSTANTS.HIDE_PHASE_SECONDS)
            );
          hideStartRef.current = nowMs;
          state.setPhase('hide', nowMs + GAME_CONSTANTS.HIDE_PHASE_SECONDS * 1000);
          return;
        }

        // Step bots in real time during VISIBLE so players see them moving before they turn invisible!
        const activeR = getActiveRadiusForRound(state.roundNumber);
        const visibleList = Object.values(state.players)
          .filter((p) => p.alive)
          .map((p) => ({ id: p.id, x: p.x, z: p.z }));
        const nextPlayers = { ...state.players };

        botsRef.current = botsRef.current.map((bot) => {
          const botSpeed =
            GAME_CONSTANTS.PLAYER_SPEED *
            (nextPlayers[bot.id]?.activeBuff === 'overcharge' ? 1.45 : 1);
          const stepped = stepBotDuringShow(bot, visibleList, dt, activeR, botSpeed);
          if (nextPlayers[stepped.id]) {
            nextPlayers[stepped.id] = {
              ...nextPlayers[stepped.id],
              x: stepped.x,
              z: stepped.z,
              angle: stepped.angle,
            };
          }
          return stepped;
        });

        useGameStore.setState({ players: nextPlayers });
        return;
      }

      if (state.phase === 'hide') {
        const elapsedHide = (nowMs - hideStartRef.current) / 1000;
        const activeR = getActiveRadiusForRound(state.roundNumber);
        const ghostList = Object.entries(state.ghosts).map(([id, g]) => ({
          id,
          x: g.x,
          z: g.z,
        }));

        const nextPlayers = { ...state.players };
        const orbCoords = state.powerUps.map((pu) => ({ x: pu.x, z: pu.z }));
        botsRef.current = botsRef.current.map((bot) => {
          const botSpeed =
            GAME_CONSTANTS.PLAYER_SPEED *
            (nextPlayers[bot.id]?.activeBuff === 'overcharge' ? 1.45 : 1);
          const stepped = stepBotDuringHide(
            bot,
            ghostList,
            dt,
            elapsedHide,
            activeR,
            botSpeed,
            orbCoords
          );
          if (nextPlayers[stepped.id]) {
            nextPlayers[stepped.id] = {
              ...nextPlayers[stepped.id],
              x: stepped.x,
              z: stepped.z,
              angle: stepped.angle,
              locked: stepped.locked,
            };
          }
          return stepped;
        });

        useGameStore.setState({ players: nextPlayers });

        const alive = Object.values(nextPlayers).filter((p) => p.alive);
        const allLocked = alive.every((p) => p.locked);

        if (allLocked || nowMs >= state.phaseEndsAtMs) {
          // Resolve round hits + floating power-ups + shields!
          const locks = alive.map((p) => ({
            userId: p.id,
            x: p.x,
            z: p.z,
            angle: p.angle,
            hasShield: p.hasShield,
            activeBuff: p.activeBuff ?? null,
          }));
          const resolution = resolveRoundHits(locks, GAME_CONSTANTS.HITBOX_RADIUS, 160, {
            powerUps: state.powerUps,
            arenaOuterRadius: GAME_CONSTANTS.ARENA_OUTER_RADIUS,
          });

          const nextBuffs: Record<string, ActiveShotBuff> = {};
          for (const col of resolution.collectedPowerUps ?? []) {
            if (col.type !== 'shield') {
              nextBuffs[col.userId] = col.type;
            }
          }
          earnedBuffsRef.current = nextBuffs;

          useGameStore.getState().applyResolution(resolution, locks);
          useGameStore
            .getState()
            .setPhase('reveal', nowMs + GAME_CONSTANTS.REVEAL_PHASE_SECONDS * 1000);
        }
        return;
      }

      if (state.phase === 'reveal' && nowMs >= state.phaseEndsAtMs) {
        const aliveAfter = Object.values(state.players).filter((p) => p.alive);
        if (aliveAfter.length <= 1) {
          const winner = aliveAfter.length === 1 ? aliveAfter[0].id : null;
          state.setMatchEnded(winner, aliveAfter.length === 0);
        } else {
          startRound(state.roundNumber + 1, state.players, earnedBuffsRef.current);
        }
      }
    }, 50);

    return () => clearInterval(interval);
  }, [startRound]);

  const handleFireShot = useCallback(() => {
    useGameStore.getState().lockLocalShot();
  }, []);

  const handleLocalFall = useCallback(() => {
    const state = useGameStore.getState();
    const alive = Object.values(state.players).filter((p) => p.alive);
    if (alive.length <= 1) {
      setTimeout(() => {
        useGameStore
          .getState()
          .setMatchEnded(alive.length === 1 ? alive[0].id : null, alive.length === 0);
      }, 2900);
    }
  }, []);

  return (
    <div className="fixed inset-0 h-[100dvh] w-screen overflow-hidden bg-[#060a16]">
      <ArenaCanvas onFireShot={handleFireShot} onPlayerFall={handleLocalFall} />
      <GameHUD />
      <TouchControls onFireShot={handleFireShot} />
      <RotateDeviceOverlay />
      <TutorialTour active={showTutorial} onComplete={handleTutorialComplete} />

      {/* Back to lobby & bot count selector (placed cleanly below top-left HUD so it never overlaps mobile joystick) */}
      <div className="fixed left-3 top-20 sm:top-auto sm:bottom-6 sm:left-44 z-20 flex items-center gap-1.5 safe-x">
        <Link
          href="/lobby"
          className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-slate-950/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:border-cyan-400/50 backdrop-blur-md"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Lobby
        </Link>
        <select
          aria-label="Cantidad de bots"
          value={botCount}
          onChange={(e) => setBotCount(Number(e.target.value))}
          className="rounded-xl border border-white/15 bg-slate-950/80 px-2 py-1.5 text-[11px] font-bold text-cyan-200 backdrop-blur-md"
        >
          {[1, 2, 3, 4, 5, 6, 7].map((n) => (
            <option key={n} value={n} className="bg-slate-950">
              {n + 1} jug.
            </option>
          ))}
        </select>
      </div>

      {/* Match End Overlay */}
      {phase === 'game_end' && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm rounded-2xl border border-cyan-400/40 bg-[#0c1224] p-6 text-center shadow-[0_0_50px_rgba(0,229,255,0.25)] space-y-4">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-cyan-400/15 text-cyan-300 border border-cyan-400/30">
              <Trophy className="h-7 w-7" />
            </div>
            <div>
              <h2 className="text-2xl font-black text-white">
                {isTie
                  ? '¡EMPATE TOTAL!'
                  : winnerId === 'local-player'
                    ? '¡VICTORIA!'
                    : `Ganó ${players[winnerId ?? '']?.username ?? 'Bot'}`}
              </h2>
              <p className="mt-1 text-xs text-slate-400">
                Modo práctica local contra bots (sin puntaje online).
              </p>
            </div>
            <div className="flex gap-2.5">
              <button
                type="button"
                onClick={() => startNewPracticeMatch(botCount)}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-400 px-4 py-2.5 text-sm font-black text-slate-950 cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                Otra partida
              </button>
              <Link
                href="/lobby"
                className="flex items-center justify-center rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-bold text-white hover:bg-white/10"
              >
                Lobby
              </Link>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
