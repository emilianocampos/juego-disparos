'use client';

import { useEffect, useRef, useState } from 'react';
import { Eye, EyeOff, Crosshair, Skull, Sparkles, Maximize2, Minimize2, Video } from 'lucide-react';
import { useGameStore } from '@/game/store/useGameStore';
import { useSettingsStore, type GraphicsQuality } from '@/game/store/useSettingsStore';
import { POWERUP_CATALOG } from '@/game/powerups/powerUpTypes';
import { AudioControls } from '@/components/ui/AudioControls';
import { audioManager } from '@/game/audio/audioManager';

const PHASE_META = {
  waiting: {
    label: 'PREPARANDO',
    hint: 'Esperando inicio de ronda...',
    color: 'border-slate-500/40 bg-slate-900/80 text-slate-200',
    icon: Sparkles,
  },
  show: {
    label: 'VISIBLE',
    hint: '¡Mirá cómo se mueven tus rivales antes de que desaparezcan!',
    color: 'border-cyan-400/50 bg-cyan-500/20 text-cyan-200',
    icon: Eye,
  },
  hide: {
    label: 'OCULTO',
    hint: 'Rivales ocultos · Movete, apuntá a ciegas y DISPARÁ',
    color: 'border-rose-500/60 bg-rose-500/20 text-rose-200',
    icon: EyeOff,
  },
  reveal: {
    label: 'REVELACIÓN',
    hint: '¡Láseres disparados!',
    color: 'border-amber-400/60 bg-amber-500/20 text-amber-200',
    icon: Crosshair,
  },
  round_end: {
    label: 'PISO COLAPSANDO',
    hint: '¡El anillo exterior se desprende!',
    color: 'border-blue-400/60 bg-blue-500/20 text-blue-200',
    icon: Skull,
  },
  game_end: {
    label: 'PARTIDA TERMINADA',
    hint: '',
    color: 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200',
    icon: Sparkles,
  },
} as const;

export function GameHUD() {
  const phase = useGameStore((s) => s.phase);
  const roundNumber = useGameStore((s) => s.roundNumber);
  const phaseEndsAtMs = useGameStore((s) => s.phaseEndsAtMs);
  const clockOffsetMs = useGameStore((s) => s.clockOffsetMs);
  const players = useGameStore((s) => s.players);
  const localPlayerId = useGameStore((s) => s.localPlayerId);
  const lastResolution = useGameStore((s) => s.lastResolution);
  const winnerId = useGameStore((s) => s.winnerId);
  const bloomEnabled = useSettingsStore((s) => s.bloomEnabled);
  const setBloomEnabled = useSettingsStore((s) => s.setBloomEnabled);
  const povEnabled = useSettingsStore((s) => s.povEnabled);
  const togglePov = useSettingsStore((s) => s.togglePov);
  const quality = useSettingsStore((s) => s.quality);
  const setQuality = useSettingsStore((s) => s.setQuality);

  const [remainingSec, setRemainingSec] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const cycleQuality = () => {
    const order: GraphicsQuality[] = ['auto', 'high', 'medium', 'low'];
    const next = order[(order.indexOf(quality) + 1) % order.length];
    setQuality(next);
  };

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // Fullscreen not supported (e.g., some iOS Safari views)
    }
  };
  const lastTickIntRef = useRef<number>(-1);
  const prevPhaseRef = useRef(phase);
  const prevRoundRef = useRef(roundNumber);

  // Unlock Web Audio on first user interaction (autoplay policy)
  useEffect(() => {
    const unlock = () => audioManager.unlock();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  // Countdown ticks + phase & round audio triggers
  useEffect(() => {
    const interval = setInterval(() => {
      const serverNow = Date.now() + clockOffsetMs;
      const diff = Math.max(0, (phaseEndsAtMs - serverNow) / 1000);
      setRemainingSec(diff);

      const whole = Math.ceil(diff);
      if ((phase === 'show' || (phase === 'hide' && whole <= 3)) && whole > 0 && whole !== lastTickIntRef.current) {
        lastTickIntRef.current = whole;
        audioManager.playTick(phase === 'hide' && whole <= 3);
      }
    }, 80);
    return () => clearInterval(interval);
  }, [phase, phaseEndsAtMs, clockOffsetMs]);

  useEffect(() => {
    if (roundNumber > prevRoundRef.current) {
      audioManager.playTileDrop();
    }
    prevRoundRef.current = roundNumber;
  }, [roundNumber]);

  useEffect(() => {
    if (phase === prevPhaseRef.current) return;
    prevPhaseRef.current = phase;

    if (phase === 'reveal') {
      const state = useGameStore.getState();
      // 3D positional laser fire for all shooters
      Object.values(state.players).forEach((p) => {
        if (p.locked) {
          audioManager.playLaserFire({ x: p.x, z: p.z });
        }
      });
      // 3D positional explosion for each eliminated player
      if (state.lastResolution && state.lastResolution.eliminatedIds.length > 0) {
        setTimeout(() => {
          state.lastResolution?.eliminatedIds.forEach((id) => {
            const victim = state.players[id];
            if (victim) {
              audioManager.playExplosion({ x: victim.x, z: victim.z });
            }
          });
        }, 120);
      }
    } else if (phase === 'game_end') {
      if (winnerId === localPlayerId) {
        audioManager.playVictory();
      } else {
        audioManager.playDefeat();
      }
    }
  }, [localPlayerId, phase, winnerId]);

  const allPlayers = Object.values(players);
  const alivePlayers = allPlayers.filter((p) => p.alive);
  const lockedCount = alivePlayers.filter((p) => p.locked).length;
  const me = players[localPlayerId];
  const myKilledIds = lastResolution?.killsByShooter?.[localPlayerId] ?? [];
  const otherEliminatedIds = (lastResolution?.eliminatedIds ?? []).filter(
    (id) => !myKilledIds.includes(id)
  );
  const myCollectedTypes = Array.from(
    new Set(
      (lastResolution?.collectedPowerUps ?? [])
        .filter((c) => c.userId === localPlayerId)
        .map((c) => c.type)
    )
  );
  const otherCollectedPowerUps = (lastResolution?.collectedPowerUps ?? []).filter(
    (c) => c.userId !== localPlayerId
  );
  const meta = PHASE_META[phase];
  const Icon = meta.icon;

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-20 p-3 sm:p-4 safe-top safe-x">
      <div className="mx-auto flex max-w-5xl items-start justify-between gap-2">
        {/* Left: Round & Alive */}
        <div id="hud-round-info" className="flex flex-col gap-1.5">
          <div className="rounded-xl border border-white/15 bg-slate-950/80 px-3 py-1.5 backdrop-blur-md">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Ronda {roundNumber}
            </span>
            <p className="text-xs sm:text-sm font-black text-white">
              Vivos: <span className="text-cyan-300">{alivePlayers.length}</span> / {allPlayers.length}
            </p>
          </div>

          {phase === 'hide' && (
            <div className="rounded-lg border border-amber-400/30 bg-slate-950/75 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
              Bloqueados: {lockedCount}/{alivePlayers.length}
            </div>
          )}

          {/* Active Power-Ups on Local Player */}
          {me && me.alive && (me.hasShield || me.activeBuff) && (
            <div className="flex flex-col gap-1">
              {me.hasShield && (
                <div className="rounded-lg border border-sky-400/50 bg-sky-500/20 px-2.5 py-1 text-[10px] font-black text-sky-200 backdrop-blur-md">
                  🛡️ ESCUDO ACTIVO (1 vida extra)
                </div>
              )}
              {me.activeBuff && (
                <div
                  className="rounded-lg border px-2.5 py-1 text-[10px] font-black text-white backdrop-blur-md"
                  style={{
                    borderColor: POWERUP_CATALOG[me.activeBuff].color,
                    backgroundColor: 'rgba(12, 18, 36, 0.85)',
                  }}
                >
                  {POWERUP_CATALOG[me.activeBuff].icon}{' '}
                  {POWERUP_CATALOG[me.activeBuff].shortLabel}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Center: Phase Badge + Countdown */}
        <div id="hud-phase" className="flex flex-col items-center gap-1">
          <div
            className={`flex items-center gap-2 rounded-2xl border px-4 py-1.5 backdrop-blur-md shadow-lg ${meta.color}`}
          >
            <Icon className="h-4 w-4" />
            <span className="text-xs sm:text-sm font-black tracking-widest">
              {meta.label}
            </span>
            {(phase === 'show' || phase === 'hide' || phase === 'reveal') && (
              <span className="ml-1 font-mono text-base sm:text-lg font-black text-white">
                {remainingSec.toFixed(1)}s
              </span>
            )}
          </div>
          {meta.hint && (
            <p className="hidden sm:block rounded-full bg-slate-950/70 px-3 py-0.5 text-[11px] font-medium text-slate-200">
              {meta.hint}
            </p>
          )}
        </div>

        {/* Right: POV, Audio, Quality, Bloom & Fullscreen */}
        <div className="pointer-events-auto flex flex-col items-end gap-1.5">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={togglePov}
              title="Vista en primera persona (Tecla V)"
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-[11px] font-black transition-colors cursor-pointer ${
                povEnabled
                  ? 'border-cyan-400 bg-cyan-400/25 text-cyan-200 shadow-[0_0_16px_rgba(0,229,255,0.35)]'
                  : 'border-white/15 bg-slate-950/80 text-slate-200 hover:border-cyan-400/50'
              }`}
            >
              <Video className="h-3.5 w-3.5" />
              POV
            </button>
            <AudioControls />
            <button
              type="button"
              onClick={cycleQuality}
              title="Calidad gráfica"
              className="rounded-xl border border-white/15 bg-slate-950/80 px-2 py-1.5 text-[10px] font-bold uppercase text-cyan-200 hover:border-cyan-400/50 cursor-pointer"
            >
              {quality}
            </button>
            <button
              type="button"
              onClick={() => setBloomEnabled(!bloomEnabled)}
              className="hidden sm:inline-flex rounded-xl border border-white/15 bg-slate-950/80 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:border-cyan-400/50 transition-colors cursor-pointer"
            >
              Glow: {bloomEnabled ? 'ON' : 'OFF'}
            </button>
            <button
              type="button"
              onClick={toggleFullscreen}
              title="Pantalla completa"
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-slate-950/80 text-slate-200 hover:border-cyan-400/50 cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
            </button>
          </div>

          {me && !me.alive && (
            <span className="rounded-lg border border-rose-500/50 bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-200">
              ELIMINADO
            </span>
          )}
        </div>
      </div>

      {/* Reveal Killfeed + Shield / Power-Up Banner */}
      {phase === 'reveal' && lastResolution && (
        <div className="mx-auto mt-3 max-w-lg text-center space-y-1.5">
          {myKilledIds.length > 0 && (
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/70 bg-amber-950/90 px-4 py-2 text-xs sm:text-sm font-black text-amber-300 shadow-[0_0_24px_rgba(251,191,36,0.35)] backdrop-blur-md">
                <Crosshair className="h-4 w-4 text-amber-300" />
                <span>
                  Mataste a:{' '}
                  <span className="text-white">
                    {myKilledIds.map((id) => players[id]?.username ?? id).join(', ')}
                  </span>
                </span>
              </span>
            </div>
          )}

          {(lastResolution.eliminatedIds.length === 0 || otherEliminatedIds.length > 0) && (
            <div>
              <div className="inline-block rounded-xl border border-white/15 bg-slate-950/85 px-4 py-2 text-xs font-bold text-white backdrop-blur-md">
                {lastResolution.eliminatedIds.length === 0 ? (
                  <span className="text-cyan-300">¡Nadie cayó en esta ronda!</span>
                ) : (
                  <span className="text-rose-300">
                    Eliminados:{' '}
                    {otherEliminatedIds
                      .map((id) => players[id]?.username ?? id)
                      .join(', ')}
                  </span>
                )}
              </div>
            </div>
          )}

          {(lastResolution.shieldBrokenIds?.length ?? 0) > 0 && (
            <div>
              <span className="inline-block rounded-xl border border-sky-400/50 bg-sky-950/90 px-3.5 py-1 text-[11px] font-black text-sky-200">
                🛡️ Salvados por Escudo:{' '}
                {(lastResolution.shieldBrokenIds ?? [])
                  .map((id) => players[id]?.username ?? id)
                  .join(', ')}
              </span>
            </div>
          )}

          {myCollectedTypes.length > 0 && (
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/70 bg-emerald-950/90 px-4 py-2 text-xs sm:text-sm font-black text-emerald-300 shadow-[0_0_24px_rgba(16,185,129,0.35)] backdrop-blur-md">
                <Sparkles className="h-4 w-4 text-emerald-300" />
                <span>
                  Obtuviste un:{' '}
                  <span className="text-white">
                    {myCollectedTypes
                      .map(
                        (type) =>
                          `${POWERUP_CATALOG[type].icon} ${POWERUP_CATALOG[type].label}`
                      )
                      .join(', ')}
                  </span>
                </span>
              </span>
            </div>
          )}

          {otherCollectedPowerUps.length > 0 && (
            <div>
              <span className="inline-block rounded-xl border border-emerald-400/40 bg-emerald-950/85 px-3.5 py-1 text-[11px] font-bold text-emerald-200">
                {otherCollectedPowerUps
                  .map(
                    (c) =>
                      `${players[c.userId]?.username ?? 'Piloto'} obtuvo ${POWERUP_CATALOG[c.type].icon} ${POWERUP_CATALOG[c.type].shortLabel}`
                  )
                  .join(' · ')}
              </span>
            </div>
          )}
        </div>
      )}

      {/* First-Person POV Center Crosshair Reticle */}
      {povEnabled && me && me.alive && phase !== 'game_end' && (
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          <div className="relative flex h-7 w-7 items-center justify-center">
            <span className="absolute h-1.5 w-1.5 rounded-full bg-cyan-300 shadow-[0_0_8px_#00e5ff]" />
            <span className="absolute inset-0 rounded-full border border-cyan-300/45" />
          </div>
        </div>
      )}
    </div>
  );
}
