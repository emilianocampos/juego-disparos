'use client';

import { useEffect, useState } from 'react';
import { RotateCw } from 'lucide-react';

/**
 * Prompts mobile users in portrait orientation to rotate their device to landscape
 * with a smooth animated rotating smartphone illustration.
 */
export function RotateDeviceOverlay() {
  const [isPortraitMobile, setIsPortraitMobile] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    const check = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      const coarsePointer =
        window.matchMedia('(pointer: coarse)').matches || w <= 640;
      setIsPortraitMobile(coarsePointer && w < 820 && h > w);
    };

    check();
    window.addEventListener('resize', check);
    window.addEventListener('orientationchange', check);
    return () => {
      window.removeEventListener('resize', check);
      window.removeEventListener('orientationchange', check);
    };
  }, []);

  if (!isPortraitMobile || dismissed) return null;

  return (
    <div className="fixed inset-0 z-40 flex flex-col items-center justify-center bg-[#060913]/92 px-6 text-center backdrop-blur-md">
      <div className="max-w-xs space-y-6">
        {/* Animated Rotating Smartphone Illustration */}
        <div className="relative mx-auto flex h-32 w-32 items-center justify-center">
          <div className="absolute inset-0 rounded-full bg-cyan-400/10 blur-xl" />

          {/* Phone outline rotating 0deg -> -90deg */}
          <div className="animate-rotate-phone relative flex h-24 w-14 flex-col items-center justify-between rounded-2xl border-2 border-cyan-400 bg-[#0d1428] p-2 shadow-[0_0_25px_rgba(0,229,255,0.4)]">
            <span className="h-1 w-5 rounded-full bg-cyan-400/60" />
            <div className="flex h-12 w-full items-center justify-center rounded-lg bg-blue-600/25 border border-blue-400/30">
              <RotateCw className="h-5 w-5 text-cyan-300" />
            </div>
            <span className="h-1.5 w-1.5 rounded-full bg-cyan-300/70" />
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="text-xl font-black tracking-wide text-white">
            Girá tu celular
          </h2>
          <p className="text-xs leading-relaxed text-slate-300">
            Poné el teléfono en <strong className="text-cyan-300">horizontal</strong> para
            tener mejor vista de la arena 3D y usar el joystick + disparo con comodidad.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="rounded-xl border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-400 hover:text-white transition-colors cursor-pointer"
        >
          Continuar en vertical igual
        </button>
      </div>
    </div>
  );
}
