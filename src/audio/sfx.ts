import { bus } from '@/core/EventBus';

/**
 * Tiny WebAudio synth for sound effects. No audio files: every sound is a
 * short envelope over one or two oscillators, so it ships at zero bytes and
 * has no licensing to credit.
 *
 * Browsers only allow audio after a user gesture, so the context is created
 * lazily on the first key press or tap. Until then `play()` is a silent no-op.
 * Press M anywhere to mute; the choice is remembered.
 */

type Wave = OscillatorType;

interface Tone {
  wave: Wave;
  /** Start and end frequency (Hz); a slide between them. */
  from: number;
  to: number;
  /** Seconds. */
  duration: number;
  volume: number;
  /** Delay before this tone starts, for arpeggios. */
  at?: number;
}

export type SfxName =
  | 'coin'
  | 'packet'
  | 'decoded'
  | 'flip0'
  | 'flip1'
  | 'blocked'
  | 'hurt'
  | 'death'
  | 'checkpoint'
  | 'complete'
  | 'gameover'
  | 'select'
  | 'confirm'
  | 'deny'
  | 'card';

const SOUNDS: Record<SfxName, Tone[]> = {
  coin: [
    { wave: 'square', from: 988, to: 988, duration: 0.05, volume: 0.12 },
    { wave: 'square', from: 1319, to: 1319, duration: 0.09, volume: 0.12, at: 0.05 },
  ],
  packet: [
    { wave: 'triangle', from: 660, to: 990, duration: 0.08, volume: 0.2 },
    { wave: 'square', from: 1320, to: 1760, duration: 0.12, volume: 0.08, at: 0.06 },
  ],
  decoded: [
    { wave: 'square', from: 523, to: 523, duration: 0.1, volume: 0.12 },
    { wave: 'square', from: 659, to: 659, duration: 0.1, volume: 0.12, at: 0.1 },
    { wave: 'square', from: 784, to: 784, duration: 0.1, volume: 0.12, at: 0.2 },
    { wave: 'square', from: 1047, to: 1047, duration: 0.25, volume: 0.14, at: 0.3 },
  ],
  // The two flip directions sound different, so you can hear which set is solid.
  flip0: [{ wave: 'sawtooth', from: 900, to: 300, duration: 0.09, volume: 0.1 }],
  flip1: [{ wave: 'sawtooth', from: 300, to: 900, duration: 0.09, volume: 0.1 }],
  blocked: [
    { wave: 'square', from: 140, to: 120, duration: 0.07, volume: 0.15 },
    { wave: 'square', from: 140, to: 110, duration: 0.07, volume: 0.15, at: 0.09 },
  ],
  hurt: [{ wave: 'square', from: 400, to: 120, duration: 0.18, volume: 0.16 }],
  death: [
    { wave: 'sawtooth', from: 600, to: 60, duration: 0.45, volume: 0.16 },
    { wave: 'square', from: 300, to: 40, duration: 0.45, volume: 0.08 },
  ],
  checkpoint: [
    { wave: 'triangle', from: 440, to: 440, duration: 0.08, volume: 0.2 },
    { wave: 'triangle', from: 880, to: 880, duration: 0.16, volume: 0.2, at: 0.08 },
  ],
  complete: [
    { wave: 'square', from: 392, to: 392, duration: 0.12, volume: 0.12 },
    { wave: 'square', from: 523, to: 523, duration: 0.12, volume: 0.12, at: 0.12 },
    { wave: 'square', from: 659, to: 659, duration: 0.12, volume: 0.12, at: 0.24 },
    { wave: 'square', from: 784, to: 784, duration: 0.35, volume: 0.13, at: 0.36 },
  ],
  gameover: [
    { wave: 'triangle', from: 392, to: 392, duration: 0.2, volume: 0.18 },
    { wave: 'triangle', from: 330, to: 330, duration: 0.2, volume: 0.18, at: 0.22 },
    { wave: 'triangle', from: 262, to: 196, duration: 0.5, volume: 0.18, at: 0.44 },
  ],
  select: [{ wave: 'square', from: 660, to: 660, duration: 0.03, volume: 0.06 }],
  confirm: [{ wave: 'square', from: 660, to: 1320, duration: 0.1, volume: 0.1 }],
  deny: [{ wave: 'square', from: 200, to: 150, duration: 0.12, volume: 0.12 }],
  card: [
    { wave: 'triangle', from: 523, to: 523, duration: 0.12, volume: 0.2 },
    { wave: 'triangle', from: 784, to: 784, duration: 0.12, volume: 0.2, at: 0.12 },
    { wave: 'square', from: 1047, to: 1047, duration: 0.12, volume: 0.1, at: 0.24 },
    { wave: 'square', from: 1568, to: 2093, duration: 0.4, volume: 0.1, at: 0.36 },
  ],
};

const MUTE_KEY = 'decodify.muted';

class Sfx {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private attached = false;
  private readyCallbacks: (() => void)[] = [];
  muted = false;

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      this.muted = window.localStorage?.getItem(MUTE_KEY) === '1';
    } catch {
      this.muted = false;
    }
    const unlock = () => this.ensureContext();
    window.addEventListener('keydown', unlock, { once: true });
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', (event) => {
      if (event.code === 'KeyM' && !event.repeat) this.toggleMute();
    });
  }

  private ensureContext(): void {
    if (this.ctx || typeof window === 'undefined') return;
    const Ctor =
      window.AudioContext ??
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    try {
      this.ctx = new Ctor();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.8;
      this.master.connect(this.ctx.destination);
    } catch {
      this.ctx = null;
      return;
    }
    for (const cb of this.readyCallbacks.splice(0)) cb();
  }

  /** The shared audio context and master gain, once a gesture has unlocked audio. */
  audio(): { ctx: AudioContext; master: GainNode } | null {
    return this.ctx && this.master ? { ctx: this.ctx, master: this.master } : null;
  }

  /** Run `cb` once audio is unlocked (right away if it already is). */
  onReady(cb: () => void): void {
    if (this.ctx) cb();
    else this.readyCallbacks.push(cb);
  }

  /** Short on-screen notice (shown by the HUD when a level is running). */
  toast(text: string): void {
    bus.emit('toast', { text });
  }

  toggleMute(): boolean {
    this.muted = !this.muted;
    try {
      window.localStorage?.setItem(MUTE_KEY, this.muted ? '1' : '0');
    } catch {
      // storage unavailable: mute still works for this session
    }
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.8;
    bus.emit('toast', { text: this.muted ? 'Sound off (M)' : 'Sound on (M)' });
    return this.muted;
  }

  play(name: SfxName): void {
    const ctx = this.ctx;
    const master = this.master;
    if (!ctx || !master || this.muted) return;
    if (ctx.state === 'suspended') void ctx.resume();

    const now = ctx.currentTime;
    for (const tone of SOUNDS[name]) {
      const start = now + (tone.at ?? 0);
      const end = start + tone.duration;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = tone.wave;
      osc.frequency.setValueAtTime(tone.from, start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, tone.to), end);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(tone.volume, start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, end);
      osc.connect(gain).connect(master);
      osc.start(start);
      osc.stop(end + 0.02);
    }
  }

  /** Hook gameplay events once. Menus call `play()` directly. */
  attachToBus(): void {
    if (this.attached) return;
    this.attached = true;
    bus.on('coins:changed', () => this.play('coin'));
    bus.on('packet:collected', ({ count, total }) => this.play(count === total ? 'decoded' : 'packet'));
    bus.on('bit:flipped', ({ state }) => this.play(state === 0 ? 'flip0' : 'flip1'));
    bus.on('bit:blocked', () => this.play('blocked'));
    bus.on('packet:locked', () => this.play('deny'));
    bus.on('player:hurt', () => this.play('hurt'));
    bus.on('player:died', () => this.play('death'));
    bus.on('checkpoint:reached', () => this.play('checkpoint'));
    bus.on('card:collected', () => this.play('card'));
    bus.on('level:complete', () => this.play('complete'));
  }
}

export const sfx = new Sfx();
