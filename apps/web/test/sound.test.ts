import { describe, expect, it } from 'vitest';
import { SOUNDS, captionFor, createSound, type AudioLike, type SoundKind } from '../src/lib/sound';

function fakeAudio() {
  const log = { oscillators: 0, sources: 0, started: 0, stopped: 0, created: 0 };
  const param = () => ({ value: 0, setValueAtTime: () => undefined, linearRampToValueAtTime: () => undefined });
  const ctx: AudioLike = {
    currentTime: 0,
    state: 'running',
    destination: {},
    sampleRate: 8000,
    createGain: () => ({ gain: param(), connect: () => undefined }),
    createOscillator: () => {
      log.oscillators++;
      return { type: '', frequency: { value: 0 }, connect: () => undefined, start: () => void log.started++, stop: () => void log.stopped++ };
    },
    createBufferSource: () => {
      log.sources++;
      return { buffer: null, connect: () => undefined, start: () => void log.started++, stop: () => void log.stopped++ };
    },
    createBiquadFilter: () => ({ connect: () => undefined, type: '', frequency: { value: 0 } }),
    createBuffer: (_c, len) => ({ getChannelData: () => new Float32Array(len) }),
  };
  return { ctx, log, make: () => (log.created++, ctx) };
}

describe('sound recipes', () => {
  const kinds = Object.keys(SOUNDS) as SoundKind[];
  it('has the four sounds from R10.1', () => {
    expect([...kinds].sort()).toEqual(['breath', 'chime', 'chord', 'hum']);
  });
  it('every sound is quiet, finite and has a caption', () => {
    for (const k of kinds) {
      expect(captionFor(k).length).toBeGreaterThan(5);
      for (const n of SOUNDS[k].notes) {
        expect(n.gain).toBeGreaterThan(0);
        expect(n.gain).toBeLessThanOrEqual(0.12);
        expect(n.freq).toBeGreaterThan(20);
        expect(n.at + n.dur).toBeLessThan(2.5);
      }
    }
  });
  it('the banish caption is the one the spec names', () => {
    expect(captionFor('chime')).toBe('A ghost was banished');
  });
});

describe('createSound', () => {
  it('is silent until switched on, and creates no audio context', () => {
    const a = fakeAudio();
    const s = createSound(a.make);
    expect(s.enabled).toBe(false);
    expect(s.play('chime')).toBe(false);
    expect(s.startHum()).toBe(false);
    expect(a.log.created).toBe(0);
    expect(a.log.started).toBe(0);
  });
  it('plays each sound once enabled, with one context for all', () => {
    const a = fakeAudio();
    const s = createSound(a.make);
    s.setEnabled(true);
    expect(s.play('breath')).toBe(true);
    expect(s.play('chime')).toBe(true);
    expect(s.play('chord')).toBe(true);
    expect(a.log.created).toBe(1);
    expect(a.log.sources).toBe(1);
    expect(a.log.oscillators).toBe(SOUNDS.chime.notes.length + SOUNDS.chord.notes.length);
  });
  it('the hum starts once, stops, and stops when sound is switched off', () => {
    const a = fakeAudio();
    const s = createSound(a.make);
    s.setEnabled(true);
    expect(s.startHum()).toBe(true);
    expect(s.startHum()).toBe(false);
    expect(s.humming).toBe(true);
    s.setEnabled(false);
    expect(s.humming).toBe(false);
    expect(a.log.stopped).toBe(1);
    expect(s.play('chime')).toBe(false);
  });
  it('survives a browser with no audio', () => {
    const s = createSound(() => null);
    s.setEnabled(true);
    expect(s.play('chime')).toBe(false);
    const t = createSound(() => {
      throw new Error('no audio');
    });
    t.setEnabled(true);
    expect(t.startHum()).toBe(false);
  });
});
