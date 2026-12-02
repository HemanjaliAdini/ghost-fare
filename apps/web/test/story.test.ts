import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { storyLineState, activeStep, sectionProgress, STORY_MIN_OPACITY, STORY_MAX_BLUR } from '../src/lib/story.js';

describe('storyLineState', () => {
  const vh = 800;
  it('is fully sharp and bright at the centre of the viewport', () => {
    expect(storyLineState(400, vh)).toEqual({ opacity: 1, blur: 0 });
  });
  it('is dim and blurred at and beyond the viewport edges', () => {
    for (const y of [0, -300, 800, 1500]) {
      const s = storyLineState(y, vh);
      expect(s.opacity).toBeCloseTo(STORY_MIN_OPACITY, 5);
      expect(s.blur).toBeCloseTo(STORY_MAX_BLUR, 5);
    }
  });
  it('is symmetric about the centre', () => {
    const a = storyLineState(400 - 150, vh);
    const b = storyLineState(400 + 150, vh);
    expect(a.opacity).toBeCloseTo(b.opacity, 10);
    expect(a.blur).toBeCloseTo(b.blur, 10);
  });
  it('falls back to fully visible for a bad viewport height or position', () => {
    expect(storyLineState(10, 0)).toEqual({ opacity: 1, blur: 0 });
    expect(storyLineState(Number.NaN, 800)).toEqual({ opacity: 1, blur: 0 });
  });
  it('property: bounded, and never brighter farther from the centre', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 200, max: 2000 }),
        fc.double({ min: -3000, max: 5000, noNaN: true }),
        fc.double({ min: -3000, max: 5000, noNaN: true }),
        (h, y1, y2) => {
          const s1 = storyLineState(y1, h);
          const s2 = storyLineState(y2, h);
          const ok = [s1, s2].every(
            (s) => s.opacity >= STORY_MIN_OPACITY - 1e-9 && s.opacity <= 1 && s.blur >= 0 && s.blur <= STORY_MAX_BLUR + 1e-9,
          );
          const d1 = Math.abs(y1 - h / 2);
          const d2 = Math.abs(y2 - h / 2);
          const ordered = d1 <= d2 ? s1.opacity >= s2.opacity - 1e-9 && s1.blur <= s2.blur + 1e-9 : s2.opacity >= s1.opacity - 1e-9 && s2.blur <= s1.blur + 1e-9;
          return ok && ordered;
        },
      ),
      { numRuns: 200 },
    );
  });
});

describe('activeStep', () => {
  it('maps progress to each step in order', () => {
    expect([0, 0.2, 0.34, 0.5, 0.67, 0.99, 1].map((p) => activeStep(p, 3))).toEqual([0, 0, 1, 1, 2, 2, 2]);
  });
  it('clamps out-of-range and bad input', () => {
    expect(activeStep(-1, 3)).toBe(0);
    expect(activeStep(5, 3)).toBe(2);
    expect(activeStep(Number.NaN, 3)).toBe(0);
    expect(activeStep(0.9, 1)).toBe(0);
  });
  it('property: always a valid index', () => {
    fc.assert(
      fc.property(fc.double({ min: -5, max: 5, noNaN: true }), fc.integer({ min: 1, max: 8 }), (p, n) => {
        const i = activeStep(p, n);
        return Number.isInteger(i) && i >= 0 && i < n;
      }),
    );
  });
});

describe('sectionProgress', () => {
  it('is 0 before the section pins, 1 when it ends, and linear between', () => {
    expect(sectionProgress(200, 2000, 800)).toBe(0);
    expect(sectionProgress(0, 2000, 800)).toBe(0);
    expect(sectionProgress(-600, 2000, 800)).toBeCloseTo(0.5, 10);
    expect(sectionProgress(-1200, 2000, 800)).toBe(1);
    expect(sectionProgress(-5000, 2000, 800)).toBe(1);
  });
  it('is 0 when the section is not taller than the viewport', () => {
    expect(sectionProgress(-10, 700, 800)).toBe(0);
  });
});
