/**
 * spooky.ts: the two small haunting touches kept on main. Pure: no DOM, no timers.
 * R1: queue-card ghost icon, filled while a ghost is open, hollow once it is answered.
 * R2: wisps that drift off a banished ghost's glyph.
 */

/** Total time a banish effect may run, wisp delays included. */
export const WISP_MS = 1300;
/** Time each wisp takes to rise and fade (matches the CSS animation). */
export const WISP_RISE_MS = 1100;
/** Gap between wisp start times: 6 wisps start at 0 to 150 ms. */
export const WISP_STEP_MS = 30;

export type IconStyle = 'filled' | 'hollow';

/** Open ghosts are filled; answered, confirmed-included and any other settled status are hollow. */
export const iconStyle = (status: string): IconStyle => (status === 'open' ? 'filled' : 'hollow');

/** Five or six wisps per banished ghost. */
export const wispCount = (seed: number): number => 5 + (Math.abs(Math.trunc(Number.isFinite(seed) ? seed : 0)) % 2);

export interface WispSpec {
  /** Sideways drift in px, -18 to +18. */
  dx: number;
  /** Upward drift in px, 40 to 60. */
  dy: number;
  /** Start delay in ms. */
  delay: number;
  /** Diameter in px, 10 to 14. */
  size: number;
}

/** Deterministic wisps for one ghost. None under reduced motion. */
export function wispSpecs(seed: number, reduced: boolean): WispSpec[] {
  if (reduced) return [];
  const s = Math.abs(Math.trunc(Number.isFinite(seed) ? seed : 0));
  return Array.from({ length: wispCount(s) }, (_, i) => ({
    dx: ((s + i * 5) % 7 - 3) * 6,
    dy: 40 + ((s + i * 3) % 5) * 5,
    delay: i * WISP_STEP_MS,
    size: 10 + ((s + i) % 3) * 2,
  }));
}

/** Small stable number from a ghost id, used to vary wisps between ghosts. */
export function seedOf(id: string): number {
  let n = 0;
  for (let i = 0; i < id.length; i++) n = (n * 31 + id.charCodeAt(i)) % 100003;
  return n;
}
