'use client';

import { useSettingsStore } from '@/game/store/useSettingsStore';

type Pos3D = { x: number; y?: number; z: number };

/**
 * Web Audio API synthesizer + 3D positional audio manager.
 * - Unlocks safely on first user gesture (respects browser autoplay policy).
 * - Independent SFX and looping background music gains + mute toggle.
 * - Uses PannerNode (HRTF / equalpower) for 3D spatialized shots & explosions in REVEAL.
 */
class AudioManager {
  private ctx: AudioContext | null = null;
  private sfxGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicStep = 0;
  private unlocked = false;

  public unlock() {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.sfxGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain.connect(this.ctx.destination);
      this.musicGain.connect(this.ctx.destination);
    }

    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }

    this.syncVolumes();
    if (!this.unlocked) {
      this.unlocked = true;
      this.startMusicLoop();
    }
  }

  public syncVolumes() {
    const { sfxVolume, musicVolume, muted } = useSettingsStore.getState();
    if (this.sfxGain && this.ctx) {
      this.sfxGain.gain.setTargetAtTime(muted ? 0 : sfxVolume, this.ctx.currentTime, 0.02);
    }
    if (this.musicGain && this.ctx) {
      this.musicGain.gain.setTargetAtTime(muted ? 0 : musicVolume * 0.28, this.ctx.currentTime, 0.05);
    }
  }

  private getOutputNode(pos?: Pos3D): AudioNode | null {
    if (!this.ctx || !this.sfxGain) return null;
    if (!pos) return this.sfxGain;

    const panner = this.ctx.createPanner();
    panner.panningModel = 'equalpower';
    panner.distanceModel = 'inverse';
    panner.refDistance = 4;
    panner.maxDistance = 45;
    panner.rolloffFactor = 1.2;
    panner.positionX.value = pos.x;
    panner.positionY.value = pos.y ?? 1;
    panner.positionZ.value = pos.z;
    panner.connect(this.sfxGain);
    return panner;
  }

  public startMusicLoop() {
    if (this.musicTimer || !this.ctx || !this.musicGain) return;
    // Sci-fi neon synthwave bassline pulse (110 BPM eighth notes)
    const bassNotes = [55, 55, 65.41, 55, 73.42, 73.42, 65.41, 49];

    this.musicTimer = setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running') return;
      const { muted, musicVolume } = useSettingsStore.getState();
      if (muted || musicVolume <= 0.01) return;

      const now = this.ctx.currentTime;
      const freq = bassNotes[this.musicStep % bassNotes.length];
      this.musicStep++;

      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(340, now);
      filter.frequency.exponentialRampToValueAtTime(120, now + 0.22);

      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.32, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);

      osc.start(now);
      osc.stop(now + 0.26);
    }, 270);
  }

  public stopMusicLoop() {
    if (this.musicTimer) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  /** Lock-in pistol charge sound */
  public playLockShot() {
    this.unlock();
    if (!this.ctx) return;
    const out = this.getOutputNode();
    if (!out) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(980, now + 0.14);

    gain.gain.setValueAtTime(0.28, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  /** High-energy laser pistol discharge (supports 3D position in REVEAL) */
  public playLaserFire(pos?: Pos3D) {
    this.unlock();
    if (!this.ctx) return;
    const out = this.getOutputNode(pos);
    if (!out) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1350, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.24);

    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.27);
  }

  /** Countdown beep (SHOW) or urgent timer tick (HIDE last 3s) */
  public playTick(urgent = false) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const out = this.getOutputNode();
    if (!out) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(urgent ? 880 : 540, now);

    gain.gain.setValueAtTime(urgent ? 0.22 : 0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.09);
  }

  /** Impact + explosion noise burst (supports 3D position in REVEAL) */
  public playExplosion(pos?: Pos3D) {
    this.unlock();
    if (!this.ctx) return;
    const out = this.getOutputNode(pos);
    if (!out) return;

    const now = this.ctx.currentTime;

    // Sub-bass boom
    const sub = this.ctx.createOscillator();
    const subGain = this.ctx.createGain();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.45);
    subGain.gain.setValueAtTime(0.55, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.5);
    sub.connect(subGain);
    subGain.connect(out);
    sub.start(now);
    sub.stop(now + 0.52);

    // White noise crackle
    const bufferSize = Math.floor(this.ctx.sampleRate * 0.42);
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.3));
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(650, now);

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.45, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(out);
    noise.start(now);
  }

  /** Floor ring cracking & falling rumble */
  public playTileDrop() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const out = this.getOutputNode();
    if (!out) return;

    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(42, now + 0.55);

    gain.gain.setValueAtTime(0.32, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.6);
  }

  /** Victory chord arpeggio */
  public playVictory() {
    this.unlock();
    if (!this.ctx) return;
    const out = this.getOutputNode();
    if (!out) return;

    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const start = this.ctx.currentTime + i * 0.09;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.24, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.46);
    });
  }

  /** Defeat descending tone */
  public playDefeat() {
    this.unlock();
    if (!this.ctx) return;
    const out = this.getOutputNode();
    if (!out) return;

    const notes = [330, 277.18, 220];
    notes.forEach((freq, i) => {
      if (!this.ctx) return;
      const start = this.ctx.currentTime + i * 0.14;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.18, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain);
      gain.connect(out);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  }
}

export const audioManager = new AudioManager();
