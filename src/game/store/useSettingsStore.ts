'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type GraphicsQuality = 'auto' | 'low' | 'medium' | 'high';

interface SettingsState {
  sfxVolume: number;
  musicVolume: number;
  muted: boolean;
  bloomEnabled: boolean;
  povEnabled: boolean;
  quality: GraphicsQuality;
  equippedSkin: string;
  equippedHat: string;
  setSfxVolume: (v: number) => void;
  setMusicVolume: (v: number) => void;
  toggleMuted: () => void;
  setBloomEnabled: (enabled: boolean) => void;
  setPovEnabled: (enabled: boolean) => void;
  togglePov: () => void;
  setQuality: (quality: GraphicsQuality) => void;
  setEquippedCosmetics: (skinId: string, hatId: string) => void;
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      sfxVolume: 0.8,
      musicVolume: 0.45,
      muted: false,
      bloomEnabled: true,
      povEnabled: false,
      quality: 'auto',
      equippedSkin: 'robot_default',
      equippedHat: 'hat_none',
      setSfxVolume: (sfxVolume) => set({ sfxVolume: Math.max(0, Math.min(1, sfxVolume)) }),
      setMusicVolume: (musicVolume) => set({ musicVolume: Math.max(0, Math.min(1, musicVolume)) }),
      toggleMuted: () => set((s) => ({ muted: !s.muted })),
      setBloomEnabled: (bloomEnabled) => set({ bloomEnabled }),
      setPovEnabled: (povEnabled) => set({ povEnabled }),
      togglePov: () => set((s) => ({ povEnabled: !s.povEnabled })),
      setQuality: (quality) => set({ quality }),
      setEquippedCosmetics: (equippedSkin, equippedHat) =>
        set({ equippedSkin, equippedHat }),
    }),
    {
      name: 'octagon-laser-settings',
    }
  )
);
