import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { iconStyle, seedOf, wispCount, wispSpecs, WISP_MS, WISP_RISE_MS } from '../src/lib/spooky';

describe('queue card ghost icon (R1)', () => {
  it('is filled while a ghost is open', () => {
    expect(iconStyle('open')).toBe('filled');
  });
  it('is hollow once a ghost is answered or confirmed included', () => {
    expect(iconStyle('answered')).toBe('hollow');
    expect(iconStyle('confirmed-included')).toBe('hollow');
  });
});

describe('banish wisps (R2)', () => {
  it('makes 5 or 6 wisps for any seed', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1e9, max: 1e9 }), (seed) => {
        const n = wispSpecs(seed, false).length;
        expect(n).toBeGreaterThanOrEqual(5);
        expect(n).toBeLessThanOrEqual(6);
        expect(n).toBe(wispCount(seed));
      }),
    );
  });
  it('makes 5 or 6 wisps for real ghost ids', () => {
    for (const id of ['g1', 'ghost-12', 'occupancy-0', '']) {
      const n = wispSpecs(seedOf(id), false).length;
      expect(n >= 5 && n <= 6).toBe(true);
    }
  });
  it('makes no wisps under reduced motion', () => {
    fc.assert(
      fc.property(fc.integer(), (seed) => {
        expect(wispSpecs(seed, true)).toEqual([]);
      }),
    );
  });
  it('finishes within 1.3 s', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e6 }), (seed) => {
        const last = Math.max(...wispSpecs(seed, false).map((w) => w.delay));
        expect(last + WISP_RISE_MS).toBeLessThanOrEqual(WISP_MS);
        expect(WISP_MS).toBeLessThanOrEqual(1300);
        expect(last).toBeLessThanOrEqual(150);
      }),
    );
  });
  it('keeps size, drift and rise in range', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1e6 }), (seed) => {
        for (const w of wispSpecs(seed, false)) {
          expect(w.size).toBeGreaterThanOrEqual(10);
          expect(w.size).toBeLessThanOrEqual(14);
          expect(Math.abs(w.dx)).toBeLessThanOrEqual(18);
          expect(w.dy).toBeGreaterThanOrEqual(40);
          expect(w.dy).toBeLessThanOrEqual(60);
        }
      }),
    );
  });
});
