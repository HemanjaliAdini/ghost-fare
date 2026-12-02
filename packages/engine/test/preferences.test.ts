import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import {
  newSession,
  rankGhosts,
  matchedPreferences,
  budgetCheck,
  parseBudget,
  normalisePreferences,
  DEFAULT_PREFERENCES,
  PREF_KEYS,
  formatINR,
} from '../src/index.js';
import type { Extraction, TripPreferences, TotalResult } from '../src/index.js';

const load = (n: string): Extraction => JSON.parse(readFileSync(`fixtures/${n}.json`, 'utf8')) as Extraction;
const prefs = (p: Partial<TripPreferences>): TripPreferences => ({ ...DEFAULT_PREFERENCES, ...p });

const arbPrefs = fc.record({
  solo: fc.boolean(),
  vegetarian: fc.boolean(),
  bigSuitcases: fc.boolean(),
  withFamily: fc.boolean(),
  budgetPaise: fc.option(fc.integer({ min: 1, max: 1e10 }), { nil: null }),
});

describe('ranking by "Your trip"', () => {
  const quotes = ['quote-a', 'quote-b', 'quote-c'].map((n) => ({ n, ghosts: newSession(load(n)).ghosts }));

  it('is a permutation: nothing is hidden, nothing is added', () => {
    for (const { ghosts } of quotes) {
      fc.assert(
        fc.property(arbPrefs, (p) => {
          const out = rankGhosts(ghosts, p);
          expect(out).toHaveLength(ghosts.length);
          expect(out.map((g) => g.id).sort()).toEqual(ghosts.map((g) => g.id).sort());
        }),
        { numRuns: 40, seed: 3 },
      );
    }
  });

  it('with nothing switched on the order is unchanged', () => {
    for (const { ghosts } of quotes) expect(rankGhosts(ghosts, DEFAULT_PREFERENCES).map((g) => g.id)).toEqual(ghosts.map((g) => g.id));
  });

  it('ghosts that matter come first, and the rest keep their order', () => {
    for (const { ghosts } of quotes) {
      fc.assert(
        fc.property(arbPrefs, (p) => {
          const out = rankGhosts(ghosts, p);
          const counts = out.map((g) => matchedPreferences(g, p).length);
          expect([...counts].sort((a, b) => b - a)).toEqual(counts);
          const rest = out.filter((g) => matchedPreferences(g, p).length === 0).map((g) => g.id);
          expect(rest).toEqual(ghosts.filter((g) => matchedPreferences(g, p).length === 0).map((g) => g.id));
        }),
        { numRuns: 40, seed: 4 },
      );
    }
  });

  it('is deterministic and idempotent', () => {
    const { ghosts } = quotes[0]!;
    fc.assert(
      fc.property(arbPrefs, (p) => {
        const once = rankGhosts(ghosts, p);
        expect(rankGhosts(once, p).map((g) => g.id)).toEqual(once.map((g) => g.id));
        expect(rankGhosts(ghosts, p).map((g) => g.id)).toEqual(once.map((g) => g.id));
      }),
      { numRuns: 40, seed: 5 },
    );
  });

  it('Travelling solo puts the shared-room ghost first on Quote A', () => {
    const { ghosts } = quotes[0]!;
    const out = rankGhosts(ghosts.slice().reverse(), prefs({ solo: true }));
    expect(out[0]!.category).toBe('occupancy');
    expect(matchedPreferences(out[0]!, prefs({ solo: true }))).toEqual(['solo']);
  });

  it('Vegetarian brings up the meals ghost, Big suitcases the luggage and train ghosts', () => {
    const { ghosts } = quotes[0]!;
    const veg = rankGhosts(ghosts, prefs({ vegetarian: true }));
    const vegFirst = veg.filter((g) => matchedPreferences(g, prefs({ vegetarian: true })).length > 0);
    expect(vegFirst.some((g) => g.rule === 'R1.1')).toBe(true);
    expect(veg.slice(0, vegFirst.length)).toEqual(vegFirst);
    const bags = rankGhosts(ghosts, prefs({ bigSuitcases: true }));
    const top = bags.slice(0, 2);
    expect(top.some((g) => g.rule === 'R1.3')).toBe(true);
    expect(top.some((g) => g.category === 'missing-leg')).toBe(true);
  });

  it('With parents or kids brings up shared rooms, entry tickets and insurance', () => {
    const c = quotes[2]!.ghosts;
    const p = prefs({ withFamily: true });
    const first = rankGhosts(c, p).filter((g) => matchedPreferences(g, p).length > 0);
    expect(first.some((g) => g.category === 'occupancy')).toBe(true);
    expect(first.some((g) => g.rule === 'R1.2')).toBe(true);
    expect(first.some((g) => g.rule === 'R1.6')).toBe(true);
  });

  it('a preference that is off never marks a ghost', () => {
    for (const { ghosts } of quotes) for (const g of ghosts) expect(matchedPreferences(g, DEFAULT_PREFERENCES)).toEqual([]);
    expect(PREF_KEYS).toHaveLength(4);
  });
});

describe('budget check', () => {
  const complete = (totalPaise: number): TotalResult => ({ status: 'complete', totalPaise, tcs: null });
  const pending = (n: number): TotalResult => ({ status: 'pending', unknownKeys: Array.from({ length: n }, () => 'visa' as const) });

  it('no budget, no check', () => {
    expect(budgetCheck(complete(100), null)).toEqual({ status: 'none' });
    expect(budgetCheck(pending(2), null)).toEqual({ status: 'none' });
  });

  it('a pending total never produces a number, whatever the budget', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e10 }), fc.integer({ min: 1, max: 7 }), (b, n) => {
        expect(budgetCheck(pending(n), b)).toEqual({ status: 'waiting', unknownCount: n });
      }),
    );
  });

  it('within and over are exact integer paise differences', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e11 }), fc.integer({ min: 0, max: 1e11 }), (b, t) => {
        const r = budgetCheck(complete(t), b);
        if (b >= t) expect(r).toEqual({ status: 'within', byPaise: b - t });
        else expect(r).toEqual({ status: 'over', byPaise: t - b });
        if (r.status === 'within' || r.status === 'over') expect(Number.isInteger(r.byPaise)).toBe(true);
      }),
    );
  });

  it('budget ₹2,50,000 against a total of ₹2,23,000 is within by ₹27,000', () => {
    const r = budgetCheck(complete(22300000), 25000000);
    expect(r).toEqual({ status: 'within', byPaise: 2700000 });
    expect(formatINR(2700000)).toBe('₹27,000');
    expect(budgetCheck(complete(26000000), 25000000)).toEqual({ status: 'over', byPaise: 1000000 });
    expect(budgetCheck(complete(25000000), 25000000)).toEqual({ status: 'within', byPaise: 0 });
  });

  it('parses the budget field like any other amount, and refuses zero, negative and junk', () => {
    expect(parseBudget('')).toEqual({ ok: true, paise: null });
    expect(parseBudget('2,50,000')).toEqual({ ok: true, paise: 25000000 });
    expect(parseBudget('2.5 lakh')).toEqual({ ok: true, paise: 25000000 });
    for (const bad of ['0', '-5', 'abc', '$100']) expect(parseBudget(bad).ok, bad).toBe(false);
  });
});

describe('saved preferences', () => {
  it('round-trips through JSON', () => {
    fc.assert(
      fc.property(arbPrefs, (p) => {
        expect(normalisePreferences(JSON.parse(JSON.stringify(p)))).toEqual(p);
      }),
    );
  });

  it('bad stored data falls back to the defaults', () => {
    for (const raw of [null, 5, 'x', [], { solo: 'yes', budgetPaise: -3 }, { budgetPaise: 1.5 }, { budgetPaise: 1e30 }]) {
      const p = normalisePreferences(raw);
      expect(p.budgetPaise).toBeNull();
      expect(p.solo).toBe(false);
    }
  });
});
