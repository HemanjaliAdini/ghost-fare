import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  EFFECT_MS,
  MAX_EFFECT_MS,
  OnceGuard,
  driftDirection,
  effectMs,
  materialiseTiming,
  riseSchedule,
  totalPhase,
  wispCount,
  wispSpecs,
  type EffectName,
} from '../src/lib/haunting';

const effects = Object.keys(EFFECT_MS) as EffectName[];

describe('riseSchedule', () => {
  it('staggers 60 ms apart when there is room', () => {
    expect(riseSchedule(5, false).delays).toEqual([0, 60, 120, 180, 240]);
  });
  it('squeezes the step for a long list (19 ghosts)', () => {
    const { delays, totalMs } = riseSchedule(19, false);
    expect(delays).toHaveLength(19);
    expect(delays[1]).toBeLessThan(60);
    expect(totalMs).toBeLessThanOrEqual(MAX_EFFECT_MS);
  });
  it('handles zero and one ghost', () => {
    expect(riseSchedule(0, false)).toEqual({ delays: [], totalMs: 0 });
    expect(riseSchedule(1, false).delays).toEqual([0]);
  });
  it('shows everything at once under reduced motion', () => {
    expect(riseSchedule(12, true)).toEqual({ delays: new Array(12).fill(0), totalMs: 0 });
  });
  it('R8.1: for any ghost count the stagger never exceeds the 1.5 s cap', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 5000 }), fc.boolean(), (n, reduced) => {
        const { delays, totalMs } = riseSchedule(n, reduced);
        expect(delays).toHaveLength(n);
        expect(totalMs).toBeLessThanOrEqual(MAX_EFFECT_MS);
        for (let i = 0; i < n; i++) {
          expect(Number.isInteger(delays[i])).toBe(true);
          expect(delays[i]! + (reduced ? 0 : EFFECT_MS.rise)).toBeLessThanOrEqual(MAX_EFFECT_MS);
          if (i > 0) expect(delays[i]!).toBeGreaterThanOrEqual(delays[i - 1]!);
          if (i > 0 && !reduced) expect(delays[i]! - delays[i - 1]!).toBeLessThanOrEqual(60);
        }
      }),
    );
  });
});

describe('OnceGuard', () => {
  it('claims a key once per load', () => {
    const g = new OnceGuard();
    expect(g.claim('g1')).toBe(true);
    expect(g.claim('g1')).toBe(false);
    expect(g.has('g1')).toBe(true);
    expect(g.claim('g2')).toBe(true);
  });
  it('a new guard (a new quote load) plays again', () => {
    expect(new OnceGuard().claim('g1')).toBe(true);
  });
});

describe('wisps', () => {
  it('are 4 to 6 per ghost', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: 1000 }), (seed) => {
        const n = wispCount(seed);
        expect(n).toBeGreaterThanOrEqual(4);
        expect(n).toBeLessThanOrEqual(6);
        expect(wispSpecs(seed, false)).toHaveLength(n);
      }),
    );
  });
  it('are deterministic and finish inside the 900 ms effect', () => {
    expect(wispSpecs(3, false)).toEqual(wispSpecs(3, false));
    for (const w of wispSpecs(2, false)) expect(w.delay + 600).toBeLessThanOrEqual(EFFECT_MS.wisps + 100);
  });
  it('do not exist under reduced motion', () => {
    expect(wispSpecs(3, true)).toEqual([]);
  });
});

describe('effect timings', () => {
  it('every effect is 0 ms under reduced motion', () => {
    for (const e of effects) expect(effectMs(e, true), e).toBe(0);
  });
  it('no effect runs longer than 1.5 s', () => {
    for (const e of effects) expect(effectMs(e, false), e).toBeLessThanOrEqual(MAX_EFFECT_MS);
  });
  it('the total row fades in over 500 ms, then the count-up starts', () => {
    expect(materialiseTiming(false)).toEqual({ fadeMs: 500, countDelayMs: 500 });
    expect(materialiseTiming(true)).toEqual({ fadeMs: 0, countDelayMs: 0 });
  });
});

describe('totalPhase', () => {
  it('solidifies only when the last unknown is answered', () => {
    expect(totalPhase(true, false)).toBe('solidify');
    expect(totalPhase(true, true)).toBe('none');
    expect(totalPhase(false, false)).toBe('none');
    expect(totalPhase(false, true)).toBe('none');
  });
});

describe('driftDirection', () => {
  it('points to the day the line moved to', () => {
    expect(driftDirection(4, 5)).toBe('down');
    expect(driftDirection(5, 4)).toBe('up');
    expect(driftDirection(4, 4)).toBe('none');
    expect(driftDirection(undefined, 4)).toBe('none');
  });
});
