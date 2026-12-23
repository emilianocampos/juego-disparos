'use client';

import { useEffect, useRef, useState } from 'react';
import { Crosshair, Lock } from 'lucide-react';
import { useGameStore } from '@/game/store/useGameStore';
import { useSettingsStore } from '@/game/store/useSettingsStore';

interface TouchControlsProps {
  onFireShot: () => void;
}

/**
 * Multitouch mobile-first controls (works seamlessly in both portrait & landscape on all phones/tablets):
 * - Left virtual joystick (independent pointerId) for movement
 * - Fullscreen drag-to-aim touch layer (independent pointerId, ignores desktop mouse) with visual aim feedback
 * - Big high-contrast DISPARAR / FIJADO button on bottom-right with haptic vibration
 */
export function TouchControls({ onFireShot }: TouchControlsProps) {
  const phase = useGameStore((s) => s.phase);
  const localPlayerId = useGameStore((s) => s.localPlayerId);
  const me = useGameStore((s) => s.players[s.localPlayerId]);
  const setMoveVector = useGameStore((s) => s.setMoveVector);
  const setLocalAimAngle = useGameStore((s) => s.setLocalAimAngle);
  const povEnabled = useSettingsStore((s) => s.povEnabled);

  const [isTouchDevice, setIsTouchDevice] = useState(false);

  useEffect(() => {
    const detect = () => {
      const coarse =
        window.matchMedia('(pointer: coarse)').matches ||
        navigator.maxTouchPoints > 0 ||
        window.innerWidth < 900;
      setIsTouchDevice(coarse);
    };
    detect();
    window.addEventListener('resize', detect);
    return () => window.removeEventListener('resize', detect);
  }, []);

  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const aimPointerId = useRef<number | null>(null);
  const aimOrigin = useRef({ x: 0, y: 0 });
  const aimLastX = useRef(0);
  const [aimIndicator, setAimIndicator] = useState<{
    ox: number;
    oy: number;
    cx: number;
    cy: number;
  } | null>(null);

  const canAct = Boolean(me && me.alive && !me.locked && (phase === 'show' || phase === 'hide'));
  const canFire = Boolean(me && me.alive && !me.locked && phase === 'hide');
  const maxRadius = 38;

  // Reset active touches if phase locks or player dies
  useEffect(() => {
    if (!canAct) {
      joyPointerId.current = null;
      aimPointerId.current = null;
      setKnob({ x: 0, y: 0 });
      setAimIndicator(null);
      setMoveVector(0, 0);
    }
  }, [canAct, setMoveVector]);

  function handleJoyDown(e: React.PointerEvent<HTMLDivElement>) {
    if (!canAct || joyPointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    joyPointerId.current = e.pointerId;
    const rect = e.currentTarget.getBoundingClientRect();
    joyOrigin.current = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };
    updateJoystick(e.clientX, e.clientY);
  }

  function updateJoystick(clientX: number, clientY: number) {
    const dx = clientX - joyOrigin.current.x;
    const dy = clientY - joyOrigin.current.y;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const kx = dist > 0 ? Math.cos(angle) * clamped : 0;
    const ky = dist > 0 ? Math.sin(angle) * clamped : 0;
    setKnob({ x: kx, y: ky });
    setMoveVector(kx / maxRadius, ky / maxRadius);
  }

  function handleJoyMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerId !== joyPointerId.current) return;
    e.stopPropagation();
    updateJoystick(e.clientX, e.clientY);
  }

  function handleJoyUp(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerId !== joyPointerId.current) return;
    e.stopPropagation();
    joyPointerId.current = null;
    setKnob({ x: 0, y: 0 });
    setMoveVector(0, 0);
  }

  function handleAimDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse') return; // Desktop mouse uses 3D raycast
    if (!canAct || aimPointerId.current !== null) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    aimPointerId.current = e.pointerId;
    aimOrigin.current = { x: e.clientX, y: e.clientY };
    aimLastX.current = e.clientX;
    setAimIndicator({
      ox: e.clientX,
      oy: e.clientY,
      cx: e.clientX,
      cy: e.clientY,
    });
  }

  function handleAimMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerId !== aimPointerId.current) return;
    e.stopPropagation();
    if (useSettingsStore.getState().povEnabled) {
      const deltaX = e.clientX - aimLastX.current;
      aimLastX.current = e.clientX;
      const state = useGameStore.getState();
      const currMe = state.players[state.localPlayerId];
      if (currMe && Math.abs(deltaX) > 0.2) {
        setLocalAimAngle(currMe.angle + deltaX * 0.0075);
      }
    } else {
      const dx = e.clientX - aimOrigin.current.x;
      const dy = e.clientY - aimOrigin.current.y;
      if (Math.hypot(dx, dy) > 4) {
        setLocalAimAngle(Math.atan2(dy, dx));
      }
    }
    setAimIndicator({
      ox: aimOrigin.current.x,
      oy: aimOrigin.current.y,
      cx: e.clientX,
      cy: e.clientY,
    });
  }

  function handleAimUp(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerId !== aimPointerId.current) return;
    e.stopPropagation();
    aimPointerId.current = null;
    setAimIndicator(null);
  }

  if (!localPlayerId) return null;

  return (
    <>
      {/* Touch drag-to-aim surface: active on ALL touch screens including landscape phones (>640px) */}
      {isTouchDevice && (
        <div
          className="fixed inset-0 z-10 pointer-events-auto game-canvas-lock"
          onPointerDown={handleAimDown}
          onPointerMove={handleAimMove}
          onPointerUp={handleAimUp}
          onPointerCancel={handleAimUp}
        >
          {aimIndicator && (
            <div
              className="pointer-events-none fixed h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border border-cyan-300/60 bg-cyan-400/15"
              style={{ left: aimIndicator.ox, top: aimIndicator.oy }}
            >
              <div
                className="absolute h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full bg-cyan-300 shadow-[0_0_12px_#00e5ff]"
                style={{
                  left: Math.max(-24, Math.min(72, 24 + (aimIndicator.cx - aimIndicator.ox) * 0.6)),
                  top: Math.max(-24, Math.min(72, 24 + (aimIndicator.cy - aimIndicator.oy) * 0.6)),
                }}
              />
            </div>
          )}
        </div>
      )}

      {/* Bottom Controls Bar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between pb-3 sm:pb-5 safe-bottom safe-x">
        {/* Left: Virtual Joystick (compact in landscape mobile, hidden on pure desktop mouse setups) */}
        {isTouchDevice ? (
          <div
            id="hud-controls-move"
            onPointerDown={handleJoyDown}
            onPointerMove={handleJoyMove}
            onPointerUp={handleJoyUp}
            onPointerCancel={handleJoyUp}
            className="pointer-events-auto relative flex h-24 w-24 sm:h-28 sm:w-28 items-center justify-center rounded-full border-2 border-cyan-400/40 bg-slate-950/65 game-canvas-lock shadow-[0_0_24px_rgba(0,0,0,0.45)]"
            aria-label="Joystick de movimiento"
          >
            <div
              className="h-11 w-11 rounded-full border border-cyan-300 bg-cyan-400/35 shadow-[0_0_16px_rgba(0,229,255,0.45)]"
              style={{ transform: `translate3d(${knob.x}px, ${knob.y}px, 0)` }}
            />
            <span className="pointer-events-none absolute -top-5 text-[10px] font-bold uppercase tracking-wider text-slate-300/80">
              Mover
            </span>
          </div>
        ) : (
          <div id="hud-controls-move" className="h-1 w-1" />
        )}

        {/* Center Hint */}
        {isTouchDevice ? (
          <div className="pointer-events-none hidden sm:block rounded-full border border-white/10 bg-slate-950/65 px-3 py-1 text-[10px] font-semibold text-slate-300">
            {povEnabled
              ? 'Arrastrá la pantalla para girar la vista en POV'
              : 'Arrastrá la pantalla para apuntar el láser'}
          </div>
        ) : (
          <div className="rounded-xl border border-white/10 bg-slate-950/75 px-3.5 py-2 text-[11px] text-slate-300 backdrop-blur-md">
            {povEnabled ? (
              <>
                <span className="font-bold text-white">WASD</span> mover ·{' '}
                <span className="font-bold text-white">Mouse / Q-E</span> girar ·{' '}
                <span className="font-bold text-cyan-300">Click / Espacio</span> disparar ·{' '}
                <span className="font-bold text-cyan-300">V</span> vista
              </>
            ) : (
              <>
                <span className="font-bold text-white">WASD / Flechas</span> mover ·{' '}
                <span className="font-bold text-white">Mouse</span> apuntar ·{' '}
                <span className="font-bold text-cyan-300">Click / Espacio</span> disparar ·{' '}
                <span className="font-bold text-cyan-300">V</span> POV
              </>
            )}
          </div>
        )}

        {/* Right: Big DISPARAR Button */}
        <button
          id="hud-controls-fire"
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            e.preventDefault();
            if (canFire) {
              if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
                navigator.vibrate(30);
              }
              onFireShot();
            }
          }}
          disabled={!canFire}
          className={`pointer-events-auto flex h-22 w-22 sm:h-24 sm:w-24 flex-col items-center justify-center gap-1 rounded-full border-2 font-black tracking-wider transition-transform game-canvas-lock cursor-pointer ${
            me?.locked
              ? 'border-amber-400 bg-amber-500/30 text-amber-200'
              : canFire
                ? 'border-rose-400 bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-[0_0_28px_rgba(255,42,109,0.55)] active:scale-90'
                : 'border-white/15 bg-slate-900/75 text-slate-500 cursor-not-allowed'
          }`}
        >
          {me?.locked ? (
            <>
              <Lock className="h-5 w-5 sm:h-6 sm:w-6" />
              <span className="text-[10px] sm:text-[11px]">FIJADO</span>
            </>
          ) : (
            <>
              <Crosshair className="h-6 w-6 sm:h-7 sm:w-7" />
              <span className="text-[11px] sm:text-xs">DISPARAR</span>
            </>
          )}
        </button>
      </div>
    </>
  );
}
