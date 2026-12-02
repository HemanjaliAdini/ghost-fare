import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MAX_EFFECT_MS, EFFECT_MS } from '../src/lib/haunting';
import { SWEEP_MS, focusCentre, pageSweep, sweepRiseDelay } from '../src/lib/lantern';

describe('pageSweep', () => {
  it('one page takes the whole 1.2 s', () => {
    expect(pageSweep(0, 1, false)).toEqual({ delayMs: 0, durationMs: SWEEP_MS });
  });
  it('splits the sweep across pages, top page first', () => {
    expect(pageSweep(0, 4, false)).toEqual({ delayMs: 0, durationMs: 300 });
    expect(pageSweep(3, 4, false)).toEqual({ delayMs: 900, durationMs: 300 });
  });
  it('is instant under reduced motion or Gentle mode', () => {
    expect(pageSweep(2, 5, true)).toEqual({ delayMs: 0, durationMs: 0 });
  });
  it('property: pages follow one another and the sweep ends within 1.2 s', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 60 }), (n) => {
        let prevEnd = 0;
        for (let i = 0; i < n; i++) {
          const { delayMs, durationMs } = pageSweep(i, n, false);
          expect(delayMs).toBeGreaterThanOrEqual(prevEnd - 1);
          prevEnd = delayMs + durationMs;
          expect(prevEnd).toBeLessThanOrEqual(SWEEP_MS + 1);
        }
      }),
    );
  });
});

describe('sweepRiseDelay', () => {
  it('a ghost lower on the page rises later', () => {
    expect(sweepRiseDelay(0, 1, 0, false)).toBe(0);
    expect(sweepRiseDelay(0, 1, 0.5, false)).toBeLessThan(sweepRiseDelay(0, 1, 0.9, false));
  });
  it('a ghost on a later page rises after one on an earlier page', () => {
    expect(sweepRiseDelay(0, 3, 1, false)).toBeLessThanOrEqual(sweepRiseDelay(1, 3, 0, false));
  });
  it('is 0 under reduced motion', () => {
    expect(sweepRiseDelay(1, 3, 0.7, true)).toBe(0);
  });
  it('property: the rise has settled by 1.5 s whatever the page, position or input', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 40 }), fc.integer({ min: 0, max: 60 }), fc.double({ min: -5, max: 5 }), (n, i, y) => {
        const d = sweepRiseDelay(i, n, y, false);
        expect(d).toBeGreaterThanOrEqual(0);
        expect(d + EFFECT_MS.rise).toBeLessThanOrEqual(MAX_EFFECT_MS);
      }),
    );
  });
  it('property: down a page the delay never decreases', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 10 }), fc.double({ min: 0, max: 1, noNaN: true }), fc.double({ min: 0, max: 1, noNaN: true }), (n, a, b) => {
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(sweepRiseDelay(0, n, lo, false)).toBeLessThanOrEqual(sweepRiseDelay(0, n, hi, false));
      }),
    );
  });
});

describe('focusCentre', () => {
  it('centres on the focused marker, relative to the page', () => {
    expect(focusCentre({ left: 300, top: 500, width: 100, height: 20 }, { left: 100, top: 400 })).toEqual({ x: 250, y: 110 });
  });
});
