'use client';

import { useEffect, useState } from 'react';
import * as THREE from 'three';
import { Check, Crosshair, Loader2 } from 'lucide-react';

export interface LoaderTaskItem {
  id: string;
  label: string;
  done: boolean;
}

interface GameLoaderProps {
  visible?: boolean;
  progress?: number;
  subtitle?: string;
  tasks?: LoaderTaskItem[];
}

export function GameLoader({
  visible = true,
  progress,
  subtitle = 'Cargando recursos reales del juego...',
  tasks,
}: GameLoaderProps) {
  const [measuredProgress, setMeasuredProgress] = useState(12);

  // When used as a standalone route loader (loading.tsx) without an explicit progress prop,
  // measure real browser document, fonts, and Three.js DefaultLoadingManager progress!
  useEffect(() => {
    if (typeof progress === 'number') return;

    let mounted = true;
    const updateFromBrowser = () => {
      if (!mounted) return;
      const docBase =
        document.readyState === 'complete'
          ? 65
          : document.readyState === 'interactive'
            ? 38
            : 18;
      setMeasuredProgress((prev) => Math.max(prev, docBase));
    };

    updateFromBrowser();
    document.addEventListener('readystatechange', updateFromBrowser);

    if (typeof document !== 'undefined' && 'fonts' in document) {
      document.fonts.ready
        .then(() => {
          if (mounted) {
            setMeasuredProgress((prev) => Math.max(prev, 85));
          }
        })
        .catch(() => {});
    }

    const prevOnProgress = THREE.DefaultLoadingManager.onProgress;
    const prevOnLoad = THREE.DefaultLoadingManager.onLoad;

    THREE.DefaultLoadingManager.onProgress = (url, itemsLoaded, itemsTotal) => {
      prevOnProgress?.(url, itemsLoaded, itemsTotal);
      if (mounted && itemsTotal > 0) {
        const pct = Math.round((itemsLoaded / itemsTotal) * 100);
        setMeasuredProgress((prev) => Math.max(prev, pct));
      }
    };

    THREE.DefaultLoadingManager.onLoad = () => {
      prevOnLoad?.();
      if (mounted) setMeasuredProgress(100);
    };

    return () => {
      mounted = false;
      document.removeEventListener('readystatechange', updateFromBrowser);
      THREE.DefaultLoadingManager.onProgress = prevOnProgress;
      THREE.DefaultLoadingManager.onLoad = prevOnLoad;
    };
  }, [progress]);

  const pct = Math.max(
    0,
    Math.min(100, Math.round(typeof progress === 'number' ? progress : measuredProgress))
  );

  // SVG circle circumference for r=44 -> 2 * PI * 44 = 276.46
  const circumference = 276.46;
  const dashOffset = circumference * (1 - pct / 100);

  return (
    <div
      aria-hidden={!visible}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#060913] bg-octagon-grid px-6 transition-opacity duration-400 ${
        visible ? 'opacity-100 pointer-events-auto' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Real Percentage Gauge + Octagonal Core */}
      <div className="relative flex h-32 w-32 items-center justify-center">
        <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full -rotate-90">
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="4"
          />
          <circle
            cx="50"
            cy="50"
            r="44"
            fill="none"
            stroke="#00e5ff"
            strokeWidth="4.5"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-300 ease-out drop-shadow-[0_0_10px_#00e5ff]"
          />
        </svg>

        {/* Inner rotating crimson octagon */}
        <svg
          viewBox="0 0 100 100"
          className="absolute h-22 w-22 animate-[spin_5s_linear_infinite_reverse] opacity-85"
        >
          <polygon
            points="30,8 70,8 92,30 92,70 70,92 30,92 8,70 8,30"
            fill="rgba(12, 18, 36, 0.9)"
            stroke="#ff2a6d"
            strokeWidth="3"
          />
        </svg>

        {/* Live Numeric Percentage */}
        <div className="relative flex flex-col items-center justify-center">
          <Crosshair className="h-4 w-4 text-cyan-300 mb-0.5" />
          <span className="font-mono text-lg font-black text-white">{pct}%</span>
        </div>
      </div>

      {/* Brand Title + Real Measured Progress Bar */}
      <div className="mt-6 text-center space-y-3.5 max-w-sm w-full">
        <div>
          <span className="text-[10px] font-black uppercase tracking-[0.28em] text-cyan-300/80">
            {pct >= 100 ? 'CARGA COMPLETA' : 'CARGANDO RECURSOS'}
          </span>
          <h2 className="mt-0.5 text-2xl sm:text-3xl font-black tracking-tight text-white">
            OCTAGON{' '}
            <span className="bg-gradient-to-r from-blue-400 via-cyan-300 to-rose-400 bg-clip-text text-transparent">
              LASER
            </span>
          </h2>
        </div>

        {/* Proportional Real Progress Bar */}
        <div className="space-y-1.5">
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-900/95 border border-white/15 p-0.5">
            <div
              className="h-full rounded-full bg-gradient-to-r from-blue-600 via-cyan-300 to-rose-500 transition-[width] duration-300 ease-out shadow-[0_0_12px_#00e5ff]"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-300">
            <span className="truncate">{subtitle}</span>
            <span className="font-mono font-black text-cyan-300 ml-2">{pct}%</span>
          </div>
        </div>

        {/* Live Real Subsystem Checklist */}
        {tasks && tasks.length > 0 && (
          <div className="grid grid-cols-2 gap-1.5 pt-1 text-left">
            {tasks.map((task) => (
              <div
                key={task.id}
                className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10px] font-bold transition-colors ${
                  task.done
                    ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
                    : 'border-white/10 bg-[#0c1224]/80 text-slate-400'
                }`}
              >
                {task.done ? (
                  <Check className="h-3 w-3 text-emerald-400 shrink-0" />
                ) : (
                  <Loader2 className="h-3 w-3 animate-spin text-cyan-400 shrink-0" />
                )}
                <span className="truncate">{task.label}</span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
