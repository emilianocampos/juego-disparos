'use client';

import { useRef, useState } from 'react';
import { Crosshair, Lock } from 'lucide-react';
import { useGameStore } from '@/game/store/useGameStore';

interface TouchControlsProps {
  onFireShot: () => void;
}

/**
 * Multitouch mobile-first controls:
 * - Left virtual joystick (independent pointerId) for movement
 * - Center/right drag pad (independent pointerId) for 360° aiming
 * - Big high-contrast DISPARAR / BLOQUEADO button on bottom-right
 */
export function TouchControls({ onFireShot }: TouchControlsProps) {
  const phase = useGameStore((s) => s.phase);
  const localPlayerId = useGameStore((s) => s.localPlayerId);
  const me = useGameStore((s) => s.players[s.localPlayerId]);
  const setMoveVector = useGameStore((s) => s.setMoveVector);
  const setLocalAimAngle = useGameStore((s) => s.setLocalAimAngle);

  const joyPointerId = useRef<number | null>(null);
  const joyOrigin = useRef({ x: 0, y: 0 });
  const [knob, setKnob] = useState({ x: 0, y: 0 });

  const aimPointerId = useRef<number | null>(null);
  const aimOrigin = useRef({ x: 0, y: 0 });

  const canAct = Boolean(me && me.alive && !me.locked && (phase === 'show' || phase === 'hide'));
  const canFire = Boolean(me && me.alive && !me.locked && phase === 'hide');
  const maxRadius = 42;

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
    if (!canAct || aimPointerId.current !== null) return;
    if (e.pointerType === 'mouse') return; // Desktop uses raycast mouse aiming
    e.currentTarget.setPointerCapture(e.pointerId);
    aimPointerId.current = e.pointerId;
    aimOrigin.current = { x: e.clientX, y: e.clientY };
  }

  function handleAimMove(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerId !== aimPointerId.current) return;
    const dx = e.clientX - aimOrigin.current.x;
    const dy = e.clientY - aimOrigin.current.y;
    if (Math.hypot(dx, dy) > 6) {
      setLocalAimAngle(Math.atan2(dy, dx));
    }
  }

  function handleAimUp(e: React.PointerEvent<HTMLDivElement>) {
    if (e.pointerId !== aimPointerId.current) return;
    aimPointerId.current = null;
  }

  if (!localPlayerId) return null;

  return (
    <>
      {/* Touch drag-to-aim overlay (mobile/tablet only, ignores mouse) */}
      <div
        className="fixed inset-0 z-10 pointer-events-auto sm:pointer-events-none game-canvas-lock"
        onPointerDown={handleAimDown}
        onPointerMove={handleAimMove}
        onPointerUp={handleAimUp}
        onPointerCancel={handleAimUp}
      />

      {/* Bottom Controls Bar */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-20 flex items-end justify-between p-4 sm:p-6 safe-bottom safe-x">
        {/* Left: Virtual Joystick (visible on touch / small screens) */}
        <div
          id="hud-controls-move"
          onPointerDown={handleJoyDown}
          onPointerMove={handleJoyMove}
          onPointerUp={handleJoyUp}
          onPointerCancel={handleJoyUp}
          className="pointer-events-auto relative flex h-28 w-28 items-center justify-center rounded-full border-2 border-cyan-400/35 bg-slate-950/60 backdrop-blur-md game-canvas-lock sm:opacity-75"
          aria-label="Joystick de movimiento"
        >
          <div
            className="h-12 w-12 rounded-full border border-cyan-300 bg-cyan-400/30 shadow-[0_0_20px_rgba(0,229,255,0.45)] transition-transform duration-75"
            style={{ transform: `translate(${knob.x}px, ${knob.y}px)` }}
          />
          <span className="pointer-events-none absolute -top-5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
            Mover
          </span>
        </div>

        {/* Center Desktop Hint */}
        <div className="hidden md:block rounded-xl border border-white/10 bg-slate-950/75 px-3.5 py-2 text-[11px] text-slate-300 backdrop-blur-md">
          <span className="font-bold text-white">WASD / Flechas</span> mover ·{' '}
          <span className="font-bold text-white">Mouse</span> apuntar ·{' '}
          <span className="font-bold text-cyan-300">Click / Espacio</span> disparar
        </div>

        {/* Right: Big DISPARAR Button */}
        <button
          id="hud-controls-fire"
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            if (canFire) onFireShot();
          }}
          disabled={!canFire}
          className={`pointer-events-auto flex h-24 w-24 sm:h-24 sm:w-28 flex-col items-center justify-center gap-1 rounded-full border-2 font-black tracking-wider transition-all game-canvas-lock cursor-pointer ${
            me?.locked
              ? 'border-amber-400 bg-amber-500/25 text-amber-200'
              : canFire
                ? 'border-rose-400 bg-gradient-to-br from-rose-500 to-pink-600 text-white shadow-[0_0_30px_rgba(255,42,109,0.55)] active:scale-95'
                : 'border-white/15 bg-slate-900/70 text-slate-500 cursor-not-allowed'
          }`}
        >
          {me?.locked ? (
            <>
              <Lock className="h-6 w-6" />
              <span className="text-[11px]">FIJADO</span>
            </>
          ) : (
            <>
              <Crosshair className="h-7 w-7" />
              <span className="text-xs">DISPARAR</span>
            </>
          )}
        </button>
      </div>
    </>
  );
}
