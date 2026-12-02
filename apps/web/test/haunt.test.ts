import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { GhostCategory } from '@ghost-fare/engine';
import { GROUPS, groupOf, toneOf, isClaimGhost, claimSentence, summonOrder } from '../src/lib/haunt.js';

const CATEGORIES: GhostCategory[] = [
  'occupancy',
  'missing-leg',
  'excluded',
  'vague-substitute',
  'conditional-charge',
  'price-volatility',
  'tax-treatment',
  'refund-risk',
  'contradiction',
];

describe('ghost groups and tones', () => {
  it('every category belongs to exactly one known group', () => {
    const ids = GROUPS.map((g) => g.id);
    for (const c of CATEGORIES) expect(ids).toContain(groupOf(c));
  });

  it('unpriced costs are amber; conditions and claims are teal', () => {
    for (const c of CATEGORIES) expect(toneOf(c)).toBe(groupOf(c) === 'costs' ? 'amber' : 'teal');
    expect(toneOf('missing-leg')).toBe('amber');
    expect(toneOf('refund-risk')).toBe('teal');
    expect(toneOf('contradiction')).toBe('teal');
  });
});

describe('the marketing claim', () => {
  it('is recognised only as a contradiction about hidden costs', () => {
    expect(isClaimGhost({ category: 'contradiction', sourceText: 'Transparent Pricing: No hidden costs.' })).toBe(true);
    expect(isClaimGhost({ category: 'contradiction', sourceText: 'Check out - 12:00 PM' })).toBe(false);
    expect(isClaimGhost({ category: 'excluded', sourceText: 'No hidden costs' })).toBe(false);
  });

  it('says how many ghosts disagree', () => {
    expect(claimSentence(20)).toBe('This quote says no hidden costs. 20 ghosts disagree.');
    expect(claimSentence(1)).toBe('This quote says no hidden costs. 1 ghost disagrees.');
  });
});

describe('summon order', () => {
  const arbGhost = fc.record({
    id: fc.uuid(),
    category: fc.constantFrom(...CATEGORIES),
    sourceText: fc.constantFrom('No hidden costs', 'Airfare', '2 Adults', 'Visa'),
    pos: fc.option(fc.integer({ min: 0, max: 1000 }), { nil: null }),
  });

  it('property: a permutation of the input, with the claim first when there is one', () => {
    fc.assert(
      fc.property(fc.array(arbGhost, { maxLength: 20 }), (gs) => {
        const out = summonOrder(gs, (g) => g.pos);
        expect(out).toHaveLength(gs.length);
        expect([...out].map((g) => g.id).sort()).toEqual([...gs].map((g) => g.id).sort());
        const firstClaim = gs.findIndex((g) => isClaimGhost(g));
        if (firstClaim !== -1) expect(isClaimGhost(out[0]!)).toBe(true);
        const rest = out.filter((g) => !isClaimGhost(g) && g.pos !== null).map((g) => g.pos!);
        expect(rest).toEqual([...rest].sort((a, b) => a - b));
      }),
    );
  });
});
