import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, SETTINGS_KEY, loadSettings, resolveEffects, saveSettings } from '../src/lib/settings';
import type { Store } from '../src/lib/prefs';

const memory = (initial?: string): Store & { data: Map<string, string> } => {
  const data = new Map<string, string>();
  if (initial !== undefined) data.set(SETTINGS_KEY, initial);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

describe('settings persistence', () => {
  it('sound and Gentle mode are off by default', () => {
    expect(DEFAULT_SETTINGS).toEqual({ gentle: false, sound: false });
    expect(loadSettings(memory())).toEqual(DEFAULT_SETTINGS);
    expect(loadSettings(null)).toEqual(DEFAULT_SETTINGS);
  });
  it('round trips', () => {
    const store = memory();
    expect(saveSettings({ gentle: true, sound: true }, store)).toBe(true);
    expect(loadSettings(store)).toEqual({ gentle: true, sound: true });
    saveSettings({ gentle: false, sound: true }, store);
    expect(loadSettings(store)).toEqual({ gentle: false, sound: true });
  });
  it('falls back to the defaults for every kind of corrupt value', () => {
    for (const raw of ['', '{', 'nope', 'null', '[]', '[true,true]', '42', '"on"', 'true']) {
      expect(loadSettings(memory(raw)), raw).toEqual(DEFAULT_SETTINGS);
    }
  });
  it('keeps a valid field when the other is wrong', () => {
    expect(loadSettings(memory('{"gentle":true,"sound":"yes"}'))).toEqual({ gentle: true, sound: false });
    expect(loadSettings(memory('{"gentle":1,"sound":true}'))).toEqual({ gentle: false, sound: true });
  });
  it('never throws when the store does', () => {
    const broken: Store = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadSettings(broken)).toEqual(DEFAULT_SETTINGS);
    expect(saveSettings({ gentle: true, sound: true }, broken)).toBe(false);
    expect(saveSettings({ gentle: true, sound: true }, null)).toBe(false);
  });
  it('property: any stored text loads as two booleans', () => {
    fc.assert(
      fc.property(fc.string(), (raw) => {
        const s = loadSettings(memory(raw));
        expect(typeof s.gentle).toBe('boolean');
        expect(typeof s.sound).toBe('boolean');
      }),
    );
  });
});

describe('resolveEffects', () => {
  it('everything runs by default except sound', () => {
    expect(resolveEffects({ gentle: false, sound: false }, false)).toEqual({
      motion: true, lantern: true, wisps: true, flicker: true, mist: true, sound: false, backdrop: true, displayFonts: true,
    });
  });
  it('sound plays only when it was switched on', () => {
    expect(resolveEffects({ gentle: false, sound: true }, false).sound).toBe(true);
  });
  it('OS reduced motion stops movement but keeps the static scene and the user\u2019s sound choice', () => {
    const e = resolveEffects({ gentle: false, sound: true }, true);
    expect([e.motion, e.lantern, e.wisps, e.flicker, e.mist]).toEqual([false, false, false, false, false]);
    expect(e.backdrop).toBe(true);
    expect(e.sound).toBe(true);
  });
  it('Gentle mode turns off every effect, the scene and the display fonts', () => {
    fc.assert(
      fc.property(fc.boolean(), fc.boolean(), (sound, os) => {
        const e = resolveEffects({ gentle: true, sound }, os);
        expect(Object.values(e)).toEqual(Object.values(e).map(() => false));
      }),
    );
  });
});
