import { sfx } from '@/audio/sfx';

/**
 * Background music: a tiny chiptune sequencer on WebAudio.
 *
 * No audio files: every track is a chord progression plus an optional
 * melody, played by four voices (bass, arpeggio, lead, drums). It routes
 * through the sfx master gain, so M mutes everything; N toggles music only.
 *
 * Scheduling uses the usual look-ahead pattern: a 25 ms timer queues every
 * note that falls in the next 120 ms on the audio clock, so timing stays
 * tight even when the game frame rate dips.
 */

export type TrackName = 'title' | 'meadow' | 'archive' | 'story' | 'ending';

type Style = 'calm' | 'bright' | 'dark' | 'pad' | 'hopeful';

interface Track {
  bpm: number;
  style: Style;
  /** One chord per bar: [bass root, ...chord tones]. */
  chords: string[][];
  /** Lead melody in 8th notes ('.' rest, '-' hold), one string per bar. */
  lead?: string[];
}

const TRACKS: Record<TrackName, Track> = {
  title: {
    bpm: 92,
    style: 'calm',
    chords: [
      ['A2', 'A3', 'C4', 'E4'],
      ['F2', 'F3', 'A3', 'C4'],
      ['C2', 'C3', 'E3', 'G3'],
      ['G2', 'G3', 'B3', 'D4'],
    ],
  },
  meadow: {
    bpm: 132,
    style: 'bright',
    chords: [
      ['C2', 'C4', 'E4', 'G4'],
      ['G2', 'G3', 'B3', 'D4'],
      ['A2', 'A3', 'C4', 'E4'],
      ['F2', 'F3', 'A3', 'C4'],
    ],
    lead: ['E5 . G5 . C6 - G5 E5', 'D5 . G5 . B5 - G5 D5', 'C5 . E5 . A5 - E5 C5', 'F5 - A5 - C6 - . .'],
  },
  archive: {
    bpm: 118,
    style: 'dark',
    chords: [
      ['A1', 'A3', 'C4', 'E4'],
      ['F1', 'F3', 'A3', 'C4'],
      ['D2', 'D3', 'F3', 'A3'],
      ['E2', 'E3', 'G#3', 'B3'],
    ],
    lead: ['A4 - - C5 E5 - D5 C5', 'C5 - - A4 F4 - - .', 'D4 - F4 - A4 - G4 F4', 'E4 - G#4 - B4 - - .'],
  },
  story: {
    bpm: 66,
    style: 'pad',
    chords: [
      ['A2', 'A3', 'C4', 'E4'],
      ['F2', 'F3', 'A3', 'C4'],
      ['D2', 'D3', 'F3', 'A3'],
      ['E2', 'E3', 'G#3', 'B3'],
    ],
  },
  ending: {
    bpm: 84,
    style: 'hopeful',
    chords: [
      ['F2', 'F3', 'A3', 'C4'],
      ['C2', 'C3', 'E3', 'G3'],
      ['G2', 'G3', 'B3', 'D4'],
      ['A2', 'A3', 'C4', 'E4'],
    ],
    lead: ['A4 - - - C5 - F5 -', 'E5 - - - D5 - C5 -', 'D5 - - - B4 - G4 -', 'C5 - - - - - - -'],
  },
};

const NOTE_INDEX: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** 'A4' -> 440 Hz. Returns 0 for anything unparseable. */
export function noteFreq(note: string): number {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(note.trim());
  if (!m) return 0;
  const semis = (NOTE_INDEX[m[1] ?? 'A'] ?? 0) + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
  const midi = (Number(m[3]) + 1) * 12 + semis;
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Expands one bar of 8th-note melody into {step, note, length in 8ths}. */
export function parseBar(bar: string): { step: number; note: string; length: number }[] {
  const tokens = bar.trim().split(/\s+/);
  const out: { step: number; note: string; length: number }[] = [];
  tokens.forEach((token, i) => {
    if (token === '-') {
      const last = out[out.length - 1];
      if (last) last.length += 1;
    } else if (token !== '.') {
      out.push({ step: i, note: token, length: 1 });
    }
  });
  return out;
}

const MUSIC_KEY = 'decodify.music';
const MUSIC_VOLUME = 0.32;
const STEPS_PER_BAR = 16;
const LOOKAHEAD_S = 0.12;
const TICK_MS = 25;

class Music {
  enabled = true;
  private track: TrackName | null = null;
  private wanted: TrackName | null = null;
  private gain: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;
  private nextTime = 0;

  constructor() {
    if (typeof window === 'undefined') return;
    try {
      this.enabled = window.localStorage?.getItem(MUSIC_KEY) !== '0';
    } catch {
      this.enabled = true;
    }
    window.addEventListener('keydown', (event) => {
      if (event.code === 'KeyN' && !event.repeat) this.toggle();
    });
    // Browsers only allow audio after a gesture; start once sfx has a context.
    sfx.onReady(() => {
      if (this.wanted) this.start(this.wanted);
    });
  }

  /** Switch to a track. Cheap to call every scene start: same track = no-op. */
  play(name: TrackName): void {
    this.wanted = name;
    if (name === this.track) return;
    this.start(name);
  }

  toggle(): void {
    this.enabled = !this.enabled;
    try {
      window.localStorage?.setItem(MUSIC_KEY, this.enabled ? '1' : '0');
    } catch {
      // storage unavailable
    }
    const audio = sfx.audio();
    if (this.gain && audio) {
      this.gain.gain.setTargetAtTime(this.enabled ? MUSIC_VOLUME : 0, audio.ctx.currentTime, 0.05);
    }
    sfx.toast(this.enabled ? 'Music on (N)' : 'Music off (N)');
  }

  private start(name: TrackName): void {
    const audio = sfx.audio();
    if (!audio) return; // no context yet: onReady starts `wanted`
    const { ctx, master } = audio;

    if (!this.gain) {
      this.gain = ctx.createGain();
      this.gain.gain.value = 0;
      this.gain.connect(master);
      this.noise = makeNoise(ctx);
    }

    // Crossfade: dip out, swap the pattern, come back in.
    const now = ctx.currentTime;
    const target = this.enabled ? MUSIC_VOLUME : 0;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setTargetAtTime(0, now, 0.08);
    this.gain.gain.setTargetAtTime(target, now + 0.35, 0.25);

    this.track = name;
    this.step = 0;
    this.nextTime = now + 0.35;
    if (!this.timer) this.timer = setInterval(() => this.tick(), TICK_MS);
  }

  private tick(): void {
    const audio = sfx.audio();
    if (!audio || !this.track || !this.gain) return;
    const { ctx } = audio;
    if (ctx.state === 'suspended') return;
    const track = TRACKS[this.track];
    const stepDur = 60 / track.bpm / 4; // 16th notes

    // After a long stall (tab hidden), skip ahead instead of bursting notes.
    if (this.nextTime < ctx.currentTime - 0.5) this.nextTime = ctx.currentTime + 0.05;

    while (this.nextTime < ctx.currentTime + LOOKAHEAD_S) {
      this.playStep(ctx, track, this.step, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step = (this.step + 1) % (track.chords.length * STEPS_PER_BAR);
    }
  }

  private playStep(ctx: AudioContext, track: Track, step: number, t: number, dur: number): void {
    const bar = Math.floor(step / STEPS_PER_BAR);
    const s = step % STEPS_PER_BAR;
    const chord = track.chords[bar] ?? [];
    const root = chord[0] ?? 'A2';
    const tones = chord.slice(1);
    const tone = (i: number) => tones[i % Math.max(1, tones.length)] ?? root;

    switch (track.style) {
      case 'calm':
        if (s === 0 || s === 8) this.voice(ctx, 'triangle', root, t, dur * 7, 0.2);
        if (s % 2 === 0) this.voice(ctx, 'sine', tone(s / 2), t, dur * 2, 0.07);
        if (s % 4 === 2) this.hat(ctx, t, 0.02);
        break;
      case 'bright':
        if (s % 2 === 0) this.voice(ctx, 'triangle', s % 4 === 0 ? root : octaveUp(root), t, dur * 1.6, 0.2);
        if (s % 2 === 1) this.voice(ctx, 'square', tone((s - 1) / 2), t, dur * 0.8, 0.025);
        this.drums(ctx, s, t, false);
        break;
      case 'dark':
        this.voice(ctx, 'triangle', root, t, dur * 0.8, s % 4 === 0 ? 0.22 : 0.12);
        if (s % 2 === 0) this.voice(ctx, 'square', tone(s / 2), t, dur * 0.7, 0.02);
        this.drums(ctx, s, t, true);
        break;
      case 'pad':
        if (s === 0) for (const n of tones) this.voice(ctx, 'triangle', n, t, dur * 15, 0.05, 0.6);
        if (s === 0) this.voice(ctx, 'sine', root, t, dur * 15, 0.12, 0.4);
        break;
      case 'hopeful':
        if (s === 0 || s === 8) this.voice(ctx, 'triangle', root, t, dur * 7, 0.18);
        if (s % 2 === 0) this.voice(ctx, 'sine', tone(s / 2), t, dur * 2, 0.06);
        if (s === 4 || s === 12) this.hat(ctx, t, 0.015);
        break;
    }

    // Lead melody is written in 8ths: trigger on even steps.
    const leadBar = track.lead?.[bar];
    if (leadBar && s % 2 === 0) {
      const lead = parseBar(leadBar).find((n) => n.step === s / 2);
      if (lead) {
        const wave: OscillatorType = track.style === 'hopeful' ? 'triangle' : 'square';
        this.voice(ctx, wave, lead.note, t, dur * 2 * lead.length * 0.92, wave === 'square' ? 0.045 : 0.12);
      }
    }
  }

  private drums(ctx: AudioContext, s: number, t: number, glitchy: boolean): void {
    if (s === 0 || s === 8 || (glitchy && s === 11)) this.kick(ctx, t);
    if (s === 4 || s === 12) this.snare(ctx, t);
    const hatEvery = glitchy ? 1 : 2;
    if (s % hatEvery === 0 && !(glitchy && Math.random() < 0.2)) this.hat(ctx, t, s % 4 === 2 ? 0.04 : 0.022);
  }

  private voice(ctx: AudioContext, wave: OscillatorType, note: string, t: number, len: number, vol: number, attack = 0.01): void {
    const freq = noteFreq(note);
    if (!freq || !this.gain) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(len, attack + 0.02));
    osc.connect(g).connect(this.gain);
    osc.start(t);
    osc.stop(t + len + 0.05);
  }

  private kick(ctx: AudioContext, t: number): void {
    if (!this.gain) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.frequency.setValueAtTime(140, t);
    osc.frequency.exponentialRampToValueAtTime(40, t + 0.12);
    g.gain.setValueAtTime(0.35, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
    osc.connect(g).connect(this.gain);
    osc.start(t);
    osc.stop(t + 0.16);
  }

  private snare(ctx: AudioContext, t: number): void {
    this.noiseHit(ctx, t, 0.1, 0.12, 'bandpass', 1800);
  }

  private hat(ctx: AudioContext, t: number, vol: number): void {
    this.noiseHit(ctx, t, 0.03, vol, 'highpass', 7000);
  }

  private noiseHit(ctx: AudioContext, t: number, len: number, vol: number, type: BiquadFilterType, freq: number): void {
    if (!this.noise || !this.gain) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    src.connect(filter).connect(g).connect(this.gain);
    src.start(t);
    src.stop(t + len + 0.02);
  }
}

function octaveUp(note: string): string {
  return note.replace(/(-?\d)$/, (d) => String(Number(d) + 1));
}

function makeNoise(ctx: AudioContext): AudioBuffer {
  const buffer = ctx.createBuffer(1, ctx.sampleRate * 0.5, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i += 1) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export const music = new Music();
