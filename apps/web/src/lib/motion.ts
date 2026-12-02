/** Motion helpers. Every effect collapses to an instant state change under prefers-reduced-motion. */
import { formatINR } from '@ghost-fare/engine';

let gentle = false;

/** Gentle mode (a saved switch) counts as reduced motion everywhere, whatever the OS says. */
export function setGentle(on: boolean): void {
  gentle = on;
}

/** The operating system's "reduce motion" setting alone. */
export const osReducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const reducedMotion = (): boolean => gentle || osReducedMotion();

/**
 * Progress and display amount for one count-up frame. `t` is clamped to [0,1]
 * so a frame timestamp earlier than `start` (rAF can precede performance.now())
 * never yields a negative amount. The result is always a non-negative integer
 * number of paise, rounded to whole rupees, and never above `paise`.
 */
export function countUpFrame(paise: number, start: number, now: number, ms: number): { t: number; paise: number } {
  const raw = ms > 0 ? (now - start) / ms : 1;
  const t = Number.isFinite(raw) ? Math.min(1, Math.max(0, raw)) : 1;
  const eased = 1 - Math.pow(1 - t, 3);
  const value = Math.round((paise * eased) / 100) * 100;
  return { t, paise: Math.min(paise, Math.max(0, value)) };
}

/**
 * Count an amount up from zero for display only. The final text is always the
 * exact engine amount; the numbers in between are decoration.
 */
export function countUp(el: HTMLElement, paise: number, ms = 800): void {
  const final = formatINR(paise);
  if (reducedMotion() || paise <= 0) {
    el.textContent = final;
    return;
  }
  let start: number | null = null;
  const step = (now: number): void => {
    start ??= now; // first rAF timestamp is the start, so t begins at 0
    const frame = countUpFrame(paise, start, now, ms);
    el.textContent = frame.t >= 1 || !el.isConnected ? final : formatINR(frame.paise);
    if (frame.t < 1 && el.isConnected) requestAnimationFrame(step);
  };
  el.textContent = formatINR(0);
  requestAnimationFrame(step);
}

/** Add a class for `ms`, then remove it. No-op when motion is reduced. */
export function pulse(el: Element | null, cls: string, ms: number): void {
  if (!el || reducedMotion()) return;
  el.classList.add(cls);
  window.setTimeout(() => el.classList.remove(cls), ms);
}
