'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high';

interface SettingsState {
  sfxVolume: number;
  musicVolume: number;
  muted: boolean;
  bloomEnabled: boolean;
  quality: GraphicsQuality;
  setSfxVolume: (v: number) => void;
  setMusicVolume: (v: number) => void;
  toggleMuted: () => void;
  setBloomEnabled: (enabled: boolean) => void;
  setQuality: (quality: GraphicsQuality) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      sfxVolume: 0.8,
      musicVolume: 0.45,
      muted: false,
      bloomEnabled: true,
      quality: 'auto',
      setSfxVolume: (sfxVolume) => set({ sfxVolume: Math.max(0, Math.min(1, sfxVolume)) }),
      setMusicVolume: (musicVolume) => set({ musicVolume: Math.max(0, Math.min(1, musicVolume)) }),
      toggleMuted: () => set((s) => ({ muted: !s.muted })),
      setBloomEnabled: (bloomEnabled) => set({ bloomEnabled }),
      setQuality: (quality) => set({ quality }),
    }),
    {
      name: 'octagon-laser-settings',
    }
  )
);
