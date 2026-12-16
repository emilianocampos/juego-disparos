'use client';

import { useState } from 'react';
import { Volume2, VolumeX, SlidersHorizontal } from 'lucide-react';
import { useSettingsStore } from '@/game/store/useSettingsStore';
import { audioManager } from '@/game/audio/audioManager';

export function AudioControls() {
  const [open, setOpen] = useState(false);
  const muted = useSettingsStore((s) => s.muted);
  const sfxVolume = useSettingsStore((s) => s.sfxVolume);
  const musicVolume = useSettingsStore((s) => s.musicVolume);
  const toggleMuted = useSettingsStore((s) => s.toggleMuted);
  const setSfxVolume = useSettingsStore((s) => s.setSfxVolume);
  const setMusicVolume = useSettingsStore((s) => s.setMusicVolume);

  return (
    <div className="relative flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => {
          audioManager.unlock();
          toggleMuted();
          setTimeout(() => audioManager.syncVolumes(), 0);
        }}
        title={muted ? 'Activar sonido' : 'Silenciar'}
        className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-slate-950/80 text-slate-200 hover:border-cyan-400/50 cursor-pointer"
      >
        {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4 text-cyan-300" />}
      </button>

      <button
        type="button"
        onClick={() => {
          audioManager.unlock();
          setOpen((v) => !v);
        }}
        title="Volumen SFX y Música"
        className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-slate-950/80 text-slate-200 hover:border-cyan-400/50 cursor-pointer"
      >
        <SlidersHorizontal className="h-3.5 w-3.5" />
      </button>

      {open && (
        <div className="absolute right-0 top-10 z-40 w-48 rounded-xl border border-blue-500/30 bg-[#0c1224]/95 p-3 shadow-2xl backdrop-blur-md space-y-3">
          <div>
            <div className="mb-1 flex justify-between text-[11px] font-bold text-slate-300">
              <span>Efectos (SFX)</span>
              <span>{Math.round(sfxVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={sfxVolume}
              onChange={(e) => {
                setSfxVolume(Number(e.target.value));
                audioManager.syncVolumes();
              }}
              className="w-full accent-cyan-400"
            />
          </div>

          <div>
            <div className="mb-1 flex justify-between text-[11px] font-bold text-slate-300">
              <span>Música</span>
              <span>{Math.round(musicVolume * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={musicVolume}
              onChange={(e) => {
                setMusicVolume(Number(e.target.value));
                audioManager.syncVolumes();
              }}
              className="w-full accent-blue-400"
            />
          </div>
        </div>
      )}
    </div>
  );
}
