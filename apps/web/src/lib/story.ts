/** Pure helpers for the scroll story and the how-it-works step. No DOM here. */

export interface StoryState {
  opacity: number;
  blur: number;
}

export const STORY_MIN_OPACITY = 0.16;
export const STORY_MAX_BLUR = 8;
const SHARP_ZONE = 0.12;
const FADE_END = 0.75;

const smoothstep = (t: number): number => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * Opacity and blur (px) for a story line whose vertical centre is `centerY`
 * in a viewport of height `viewportH`. Sharp and bright at the viewport centre,
 * dim and blurred toward the edges. Symmetric about the centre.
 */
export function storyLineState(centerY: number, viewportH: number): StoryState {
  if (!(viewportH > 0) || !Number.isFinite(centerY)) return { opacity: 1, blur: 0 };
  const half = viewportH / 2;
  const d = Math.min(1, Math.abs(centerY - half) / half);
  const k = smoothstep((d - SHARP_ZONE) / (FADE_END - SHARP_ZONE));
  return {
    opacity: 1 - k * (1 - STORY_MIN_OPACITY),
    blur: k * STORY_MAX_BLUR,
  };
}

/**
 * Which step (0 .. count-1) is active for a scroll progress through the
 * section (0 at the start, 1 at the end). Out-of-range progress is clamped.
 */
export function activeStep(progress: number, count: number): number {
  if (count <= 1 || !Number.isFinite(progress)) return 0;
  const p = Math.min(1, Math.max(0, progress));
  return Math.min(count - 1, Math.floor(p * count));
}

/**
 * Scroll progress through a tall section with a sticky inner block:
 * 0 when its top reaches the viewport top, 1 when its bottom reaches the viewport bottom.
 */
export function sectionProgress(rectTop: number, rectHeight: number, viewportH: number): number {
  const span = rectHeight - viewportH;
  if (!(span > 0)) return 0;
  return Math.min(1, Math.max(0, -rectTop / span));
}
