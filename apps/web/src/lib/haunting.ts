/**
 * haunting.ts – timing and state rules for the haunting pass. Pure: no DOM, no timers.
 * Every function that depends on motion takes `reduced` so it can be tested directly.
 * Under reduced motion each effect is skipped, which leaves the final state at once.
 */

/** Nothing the user needs to read may be delayed longer than this. */
export const MAX_EFFECT_MS = 1500;

export const EFFECT_MS = {
  rise: 600,
  shiver: 300,
  haloOut: 600,
  wisps: 900,
  materialise: 500,
  solidify: 700,
  flicker: 900,
  ping: 1400,
} as const;

export type EffectName = keyof typeof EFFECT_MS;

/** Gap between two ghosts rising, in reading order. */
export const RISE_STEP_MS = 60;

/** How long an effect runs. 0 under reduced motion (the final state shows at once). */
export const effectMs = (effect: EffectName, reduced: boolean): number => (reduced ? 0 : EFFECT_MS[effect]);

export interface RiseSchedule {
  /** Start delay of each ghost's rise, in reading order. */
  delays: number[];
  /** Time until the last rise has settled. */
  totalMs: number;
}

/**
 * Stagger for `count` ghosts: 60 ms apart, squeezed so the last rise has settled
 * within 1.5 s however many ghosts there are. Whole milliseconds, never decreasing.
 */
export function riseSchedule(count: number, reduced: boolean): RiseSchedule {
  const n = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (reduced || n === 0) return { delays: new Array<number>(n).fill(0), totalMs: 0 };
  const rise = EFFECT_MS.rise;
  const step = n > 1 ? Math.min(RISE_STEP_MS, (MAX_EFFECT_MS - rise) / (n - 1)) : 0;
  const delays = Array.from({ length: n }, (_, i) => Math.floor(i * step));
  return { delays, totalMs: delays[n - 1]! + rise };
}

/** True the first time a key is claimed. One guard per quote load keeps a rise from replaying. */
export class OnceGuard {
  private seen = new Set<string>();
  claim(key: string): boolean {
    if (this.seen.has(key)) return false;
    this.seen.add(key);
    return true;
  }
  has(key: string): boolean {
    return this.seen.has(key);
  }
}

/** Four to six wisps per banished ghost. */
export const wispCount = (seed: number): number => 4 + (Math.abs(Math.trunc(seed)) % 3);

export interface WispSpec {
  /** Sideways drift in px. */
  dx: number;
  /** Start delay in ms (the last one still ends inside the 900 ms effect). */
  delay: number;
  /** Diameter in px. */
  size: number;
}

/** Deterministic wisps for one ghost. None under reduced motion. */
export function wispSpecs(seed: number, reduced: boolean): WispSpec[] {
  if (reduced) return [];
  const n = wispCount(seed);
  const s = Math.abs(Math.trunc(seed));
  return Array.from({ length: n }, (_, i) => ({
    dx: ((((s + i * 5) % 7) - 3) * 5),
    delay: i * 70,
    size: 4 + ((s + i) % 3) * 2,
  }));
}

/** The changed total row fades in, then the count-up runs. */
export function materialiseTiming(reduced: boolean): { fadeMs: number; countDelayMs: number } {
  const fadeMs = effectMs('materialise', reduced);
  return { fadeMs, countDelayMs: fadeMs };
}

/** The total solidifies only when the last unknown has just been answered. */
export const totalPhase = (wasPending: boolean, isPending: boolean): 'solidify' | 'none' =>
  wasPending && !isPending ? 'solidify' : 'none';

/** Which way a moved séance line points: to a later day (down) or an earlier day (up). */
export function driftDirection(fromDay: number | undefined, toDay: number | undefined): 'down' | 'up' | 'none' {
  if (fromDay === undefined || toDay === undefined || fromDay === toDay) return 'none';
  return toDay > fromDay ? 'down' : 'up';
}
