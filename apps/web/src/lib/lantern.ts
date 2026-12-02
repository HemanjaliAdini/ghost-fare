/**
 * lantern.ts – timing for the lantern sweep and where the lantern goes. Pure: no DOM, no timers.
 * The sweep runs top to bottom over 1.2 s across all pages, and each ghost rises as it passes,
 * with the last rise settled within the 1.5 s limit.
 */
import { EFFECT_MS, MAX_EFFECT_MS } from './haunting.js';

export const SWEEP_MS = 1200;

const clamp01 = (n: number): number => (Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0);

/** When the sweep reaches page `pageIndex` of `pageCount`, and how long it takes to cross it. */
export function pageSweep(pageIndex: number, pageCount: number, reduced: boolean): { delayMs: number; durationMs: number } {
  if (reduced || pageCount <= 0) return { delayMs: 0, durationMs: 0 };
  const i = Math.min(Math.max(0, Math.floor(pageIndex)), pageCount - 1);
  const each = SWEEP_MS / pageCount;
  return { delayMs: Math.round(i * each), durationMs: Math.round(each) };
}

/**
 * Start delay of a ghost's rise: when the lantern reaches its line, scaled so the rise
 * (600 ms) has settled by 1.5 s. `yFrac` is the ghost's height on its page, 0 (top) to 1 (bottom).
 */
export function sweepRiseDelay(pageIndex: number, pageCount: number, yFrac: number, reduced: boolean): number {
  if (reduced || pageCount <= 0) return 0;
  const { delayMs, durationMs } = pageSweep(pageIndex, pageCount, false);
  const arrival = delayMs + clamp01(yFrac) * durationMs;
  const scale = (MAX_EFFECT_MS - EFFECT_MS.rise) / SWEEP_MS;
  return Math.floor(arrival * scale);
}

/** Centre of a focused marker relative to its page, so the lantern follows keyboard focus. */
export function focusCentre(
  rect: { left: number; top: number; width: number; height: number },
  pageRect: { left: number; top: number },
): { x: number; y: number } {
  return { x: Math.round(rect.left - pageRect.left + rect.width / 2), y: Math.round(rect.top - pageRect.top + rect.height / 2) };
}
