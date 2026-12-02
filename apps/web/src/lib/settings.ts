/**
 * settings.ts – the two switches a visitor can flip (Sound, Gentle mode), saved in localStorage,
 * and the one place that decides which haunting effects run. Pure: the store and the OS
 * reduced-motion flag are passed in, so tests need no browser.
 */
import { defaultStore, type Store } from './prefs.js';

export const SETTINGS_KEY = 'ghost-fare:settings:v1';

export interface Settings {
  /** Calm view: no fog, flicker, wisps, lantern, sound, backdrop scene or display fonts. */
  gentle: boolean;
  /** Synthesised sounds. Off by default. */
  sound: boolean;
}

export const DEFAULT_SETTINGS: Settings = { gentle: false, sound: false };

/** Reads the saved switches. Anything missing, corrupt or of the wrong type falls back to the default. */
export function loadSettings(store: Store | null = defaultStore()): Settings {
  if (!store) return { ...DEFAULT_SETTINGS };
  try {
    const raw = store.getItem(SETTINGS_KEY);
    if (raw === null) return { ...DEFAULT_SETTINGS };
    const data: unknown = JSON.parse(raw);
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return { ...DEFAULT_SETTINGS };
    const o = data as Record<string, unknown>;
    return {
      gentle: typeof o.gentle === 'boolean' ? o.gentle : DEFAULT_SETTINGS.gentle,
      sound: typeof o.sound === 'boolean' ? o.sound : DEFAULT_SETTINGS.sound,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

/** Returns false when the browser refused the write. The page keeps working for this visit. */
export function saveSettings(settings: Settings, store: Store | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(SETTINGS_KEY, JSON.stringify({ gentle: settings.gentle, sound: settings.sound }));
    return true;
  } catch {
    return false;
  }
}

export interface Effects {
  /** Animated effects (fog drift, flicker, wisps, rises) may run. */
  motion: boolean;
  lantern: boolean;
  wisps: boolean;
  flicker: boolean;
  mist: boolean;
  sound: boolean;
  /** The candlelit backdrop scene. It is static under OS reduced motion; Gentle removes it. */
  backdrop: boolean;
  /** Creepster and Special Elite instead of Satoshi. */
  displayFonts: boolean;
}

/**
 * What runs, given the saved switches and the OS reduced-motion setting.
 * Gentle mode removes everything. OS reduced motion removes movement but keeps the static scene,
 * and does not mute sound, which the visitor has to switch on themselves.
 */
export function resolveEffects(settings: Settings, osReduced: boolean): Effects {
  const motion = !(settings.gentle || osReduced);
  return {
    motion,
    lantern: motion,
    wisps: motion,
    flicker: motion,
    mist: motion,
    sound: settings.sound && !settings.gentle,
    backdrop: !settings.gentle,
    displayFonts: !settings.gentle,
  };
}
