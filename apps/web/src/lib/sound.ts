/**
 * sound.ts – four tiny sounds made with the Web Audio API (no audio files), off by default.
 * The recipes are plain data. The audio context is injected, so tests use a fake one.
 * Every sound has a caption, shown as a toast by the caller, so nothing depends on hearing it.
 */

export type SoundKind = 'breath' | 'hum' | 'chime' | 'chord';

export interface Note {
  /** Frequency in Hz (for `noise`, the centre of the band-pass filter). */
  freq: number;
  /** Start, in seconds after the sound is triggered. */
  at: number;
  /** Length in seconds. */
  dur: number;
  /** Peak gain, 0 to 1. */
  gain: number;
  type: 'sine' | 'triangle' | 'noise';
}

export interface Recipe {
  caption: string;
  notes: Note[];
  /** Plays until stopped. */
  loop?: boolean;
}

/** Nothing here is loud: every peak gain is at most 0.12. */
export const SOUNDS: Record<SoundKind, Recipe> = {
  breath: { caption: 'Ghosts rose', notes: [{ freq: 700, at: 0, dur: 0.9, gain: 0.06, type: 'noise' }] },
  hum: { caption: 'A low hum: the total is still pending', loop: true, notes: [{ freq: 110, at: 0, dur: 1, gain: 0.035, type: 'sine' }] },
  chime: {
    caption: 'A ghost was banished',
    notes: [
      { freq: 880, at: 0, dur: 0.7, gain: 0.08, type: 'sine' },
      { freq: 1318.5, at: 0.09, dur: 0.8, gain: 0.05, type: 'sine' },
    ],
  },
  chord: {
    caption: 'The true total is complete',
    notes: [
      { freq: 261.63, at: 0, dur: 1.6, gain: 0.07, type: 'triangle' },
      { freq: 329.63, at: 0.06, dur: 1.6, gain: 0.06, type: 'triangle' },
      { freq: 392, at: 0.12, dur: 1.6, gain: 0.06, type: 'triangle' },
      { freq: 523.25, at: 0.18, dur: 1.5, gain: 0.04, type: 'sine' },
    ],
  },
};

export const captionFor = (kind: SoundKind): string => SOUNDS[kind].caption;

/** The part of the Web Audio API this file uses, so a fake can stand in for it. */
export interface AudioLike {
  currentTime: number;
  state?: string;
  destination: unknown;
  resume?: () => Promise<void> | void;
  createGain(): { gain: { value: number; setValueAtTime(v: number, t: number): unknown; linearRampToValueAtTime(v: number, t: number): unknown }; connect(n: unknown): unknown; disconnect?(): void };
  createOscillator(): { type: string; frequency: { value: number }; connect(n: unknown): unknown; start(t?: number): void; stop(t?: number): void };
  createBufferSource?(): { buffer: unknown; connect(n: unknown): unknown; start(t?: number): void; stop(t?: number): void };
  createBiquadFilter?(): { type: string; frequency: { value: number }; Q?: { value: number }; connect(n: unknown): unknown };
  createBuffer?(channels: number, length: number, rate: number): { getChannelData(c: number): Float32Array };
  sampleRate?: number;
}

export interface SoundPlayer {
  readonly enabled: boolean;
  /**
   * Turn sound on or off. Browsers only start audio after a click or key press, so pass
   * `fromGesture` from the toggle's handler to create the audio context right away.
   */
  setEnabled(on: boolean, fromGesture?: boolean): void;
  /** Play one sound. Returns false (and makes no noise) when sound is off or unavailable. */
  play(kind: Exclude<SoundKind, 'hum'>): boolean;
  startHum(): boolean;
  stopHum(): void;
  readonly humming: boolean;
}

export function createSound(makeContext: () => AudioLike | null): SoundPlayer {
  let ctx: AudioLike | null = null;
  let enabled = false;
  let hum: { stop: () => void } | null = null;

  const ensure = (): AudioLike | null => {
    if (!ctx) {
      try {
        ctx = makeContext();
      } catch {
        ctx = null;
      }
    }
    if (ctx && ctx.state === 'suspended') void ctx.resume?.();
    return ctx;
  };

  /** One note with a soft attack and a long fade, so nothing clicks. */
  const voice = (c: AudioLike, note: Note, startAt: number, loop: boolean): { stop: () => void } | null => {
    const out = c.createGain();
    const g = out.gain;
    g.setValueAtTime(0, startAt);
    g.linearRampToValueAtTime(note.gain, startAt + Math.min(0.15, note.dur / 3));
    if (!loop) g.linearRampToValueAtTime(0, startAt + note.dur);
    out.connect(c.destination);
    if (note.type === 'noise') {
      if (!c.createBuffer || !c.createBufferSource || !c.createBiquadFilter) return null;
      const rate = c.sampleRate ?? 44100;
      const buf = c.createBuffer(1, Math.max(1, Math.floor(rate * note.dur)), rate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      const src = c.createBufferSource();
      src.buffer = buf;
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = note.freq;
      src.connect(f);
      f.connect(out);
      src.start(startAt);
      return { stop: () => src.stop() };
    }
    const osc = c.createOscillator();
    osc.type = note.type;
    osc.frequency.value = note.freq;
    osc.connect(out);
    osc.start(startAt);
    if (!loop) osc.stop(startAt + note.dur + 0.05);
    return {
      stop: () => {
        g.linearRampToValueAtTime(0, c.currentTime + 0.3);
        osc.stop(c.currentTime + 0.35);
      },
    };
  };

  return {
    get enabled() {
      return enabled;
    },
    get humming() {
      return hum !== null;
    },
    setEnabled(on, fromGesture = false) {
      enabled = on;
      if (on && fromGesture) ensure();
      else this.stopHum();
    },
    play(kind) {
      if (!enabled) return false;
      const c = ensure();
      if (!c) return false;
      const t = c.currentTime;
      for (const n of SOUNDS[kind].notes) voice(c, n, t + n.at, false);
      return true;
    },
    startHum() {
      if (!enabled || hum) return false;
      const c = ensure();
      if (!c) return false;
      const stops = SOUNDS.hum.notes.map((n) => voice(c, n, c.currentTime, true)).filter((v): v is { stop: () => void } => v !== null);
      hum = { stop: () => stops.forEach((s) => s.stop()) };
      return true;
    },
    stopHum() {
      hum?.stop();
      hum = null;
    },
  };
}

/** A real AudioContext, or null where the browser has none. */
export function browserAudio(): AudioLike | null {
  const Ctor = (globalThis as unknown as { AudioContext?: new () => AudioLike; webkitAudioContext?: new () => AudioLike }).AudioContext
    ?? (globalThis as unknown as { webkitAudioContext?: new () => AudioLike }).webkitAudioContext;
  return Ctor ? new Ctor() : null;
}
