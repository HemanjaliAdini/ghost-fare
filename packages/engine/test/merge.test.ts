import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { mergeGhosts, mergeKey, sourcesOf, newSession, answerGhost, computeTotal, buildAskMessage } from '../src/index.js';
import type { Extraction, GhostCategory, UiGhost } from '../src/index.js';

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
const KEYS = [null, 'land', 'tickets', 'transfers', 'airfare', 'visa', 'gst', 'tcs'] as const;

let n = 0;
const ghost = (p: Partial<UiGhost> & { category: GhostCategory; sourceText: string }): UiGhost => {
  const id = p.id ?? `g${++n}`;
  return {
    id,
    category: p.category,
    sourceText: p.sourceText,
    reason: p.reason ?? 'reason',
    question: p.question ?? `Q about ${p.sourceText}?`,
    status: p.status ?? 'open',
    componentKey: p.componentKey ?? null,
    ...(p.rule !== undefined ? { rule: p.rule } : {}),
    pageHint: p.pageHint ?? null,
    sources: p.sources ?? [{ text: p.sourceText, pageHint: p.pageHint ?? null }],
    priceAffecting: true,
    label: 'x',
    note: null,
    unclear: false,
  };
};

const arbGhost = fc
  .record({
    category: fc.constantFrom(...CATEGORIES),
    text: fc.stringOf(fc.constantFrom(...'abcdefg h'), { minLength: 1, maxLength: 8 }).filter((t) => t.trim() !== ''),
    key: fc.constantFrom(...KEYS),
    rule: fc.constantFrom(undefined, 'R1.1', 'R1.2', 'R1.9'),
    page: fc.option(fc.integer({ min: 0, max: 6 }), { nil: null }),
  })
  .map((r) => ghost({ category: r.category, sourceText: r.text, componentKey: r.key, ...(r.rule ? { rule: r.rule } : {}), pageHint: r.page }));

const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const allSources = (gs: readonly UiGhost[]): string[] => gs.flatMap((g) => sourcesOf(g).map((s) => `${g.category}|${norm(s.text)}`));

describe('mergeGhosts (property tests)', () => {
  it('is idempotent', () => {
    fc.assert(
      fc.property(fc.array(arbGhost, { maxLength: 25 }), (gs) => {
        const once = mergeGhosts(gs);
        expect(mergeGhosts(once)).toEqual(once);
      }),
      { numRuns: 300, seed: 7 },
    );
  });

  it('never loses a source', () => {
    fc.assert(
      fc.property(fc.array(arbGhost, { maxLength: 25 }), (gs) => {
        const out = new Set(allSources(mergeGhosts(gs)));
        for (const s of allSources(gs)) expect(out.has(s), s).toBe(true);
      }),
      { numRuns: 300, seed: 8 },
    );
  });

  it('never merges ghosts of different categories', () => {
    fc.assert(
      fc.property(fc.array(arbGhost, { maxLength: 25 }), (gs) => {
        const out = mergeGhosts(gs);
        for (const m of out) {
          // Every source of a merged ghost came from an input ghost of the same category.
          for (const s of sourcesOf(m)) {
            const origin = gs.filter((g) => sourcesOf(g).some((x) => norm(x.text) === norm(s.text)));
            expect(origin.some((g) => g.category === m.category), s.text).toBe(true);
          }
          expect(mergeKey(m).startsWith(`${m.category}|`)).toBe(true);
        }
        // Output ghosts with different categories never share a merge key.
        const keys = out.map(mergeKey);
        expect(new Set(keys).size).toBe(keys.length);
      }),
      { numRuns: 300, seed: 9 },
    );
  });

  it('keeps order of first appearance and never adds ghosts', () => {
    fc.assert(
      fc.property(fc.array(arbGhost, { maxLength: 25 }), (gs) => {
        const out = mergeGhosts(gs);
        expect(out.length).toBeLessThanOrEqual(gs.length);
        const ids = gs.map((g) => g.id);
        const positions = out.map((m) => ids.indexOf(m.id));
        expect(positions.every((p) => p >= 0)).toBe(true);
        expect([...positions].sort((a, b) => a - b)).toEqual(positions);
      }),
      { numRuns: 200, seed: 10 },
    );
  });
});

describe('mergeGhosts (examples)', () => {
  it('three shared-room wordings become one ghost with three sources', () => {
    const m = mergeGhosts([
      ghost({ category: 'occupancy', sourceText: '2 Adults', componentKey: 'land', question: 'Land?' }),
      ghost({ category: 'occupancy', sourceText: '1 Double Bed', componentKey: 'land', question: 'Land?' }),
      ghost({ category: 'occupancy', sourceText: 'Total No. of adults (2)', componentKey: 'land', question: 'Land?' }),
    ]);
    expect(m).toHaveLength(1);
    expect(m[0]!.sources.map((s) => s.text)).toEqual(['2 Adults', '1 Double Bed', 'Total No. of adults (2)']);
    expect(m[0]!.sourceText).toBe('2 Adults');
    expect(m[0]!.question).toBe('Land?');
  });

  it('keeps each source with its own page', () => {
    const m = mergeGhosts([
      ghost({ category: 'occupancy', sourceText: '2 Adults', componentKey: 'land', pageHint: 0 }),
      ghost({ category: 'occupancy', sourceText: 'Total No. of adults (2)', componentKey: 'land', pageHint: 2 }),
    ])[0]!;
    expect(m.sources.map((s) => s.pageHint)).toEqual([0, 2]);
  });

  it('does not merge different questions in one category', () => {
    const m = mergeGhosts([
      ghost({ category: 'excluded', sourceText: 'Airfare', componentKey: 'airfare' }),
      ghost({ category: 'excluded', sourceText: 'Breakfast at Hotel', rule: 'R1.1' }),
      ghost({ category: 'excluded', sourceText: 'Travel Insurance', rule: 'R1.6' }),
      ghost({ category: 'contradiction', sourceText: 'No hidden costs' }),
      ghost({ category: 'contradiction', sourceText: 'Check out - 12:00 PM' }),
    ]);
    expect(m).toHaveLength(5);
  });

  it('a merged ghost is open if any member is open', () => {
    const m = mergeGhosts([
      ghost({ category: 'vague-substitute', sourceText: 'A or similar', status: 'answered' }),
      ghost({ category: 'vague-substitute', sourceText: 'B or similar', status: 'open' }),
    ])[0]!;
    expect(m.status).toBe('open');
  });
});

describe('merged ghosts on the real quotes', () => {
  const load = (n: string): Extraction => JSON.parse(readFileSync(`fixtures/${n}.json`, 'utf8')) as Extraction;
  const count = (n: string, cat: GhostCategory): number => newSession(load(n)).ghosts.filter((g) => g.category === cat).length;

  it('Quote A: one shared-room ghost with three sources, one journey ghost with two', () => {
    const s = newSession(load('quote-a'));
    const occ = s.ghosts.filter((g) => g.category === 'occupancy');
    expect(occ).toHaveLength(1);
    expect(occ[0]!.sources.map((x) => x.text)).toEqual(['2 Adults', '1 Double Bed', 'Total No. of adults (2)']);
    const legs = s.ghosts.filter((g) => g.category === 'missing-leg');
    expect(legs).toHaveLength(1);
    expect(legs[0]!.sources).toHaveLength(2);
  });

  it('ghost counts after merging', () => {
    expect(newSession(load('quote-a')).ghosts).toHaveLength(16);
    expect(newSession(load('quote-b')).ghosts).toHaveLength(15);
    expect(newSession(load('quote-c')).ghosts).toHaveLength(19);
    expect(count('quote-c', 'occupancy')).toBe(1);
  });

  it('answering the merged ghost once banishes it and sets the component once', () => {
    let s = newSession(load('quote-a'));
    const occ = s.ghosts.find((g) => g.category === 'occupancy')!;
    s = answerGhost(s, occ.id, { kind: 'amount', paise: 15000000 });
    expect(s.ghosts.find((g) => g.id === occ.id)!.status).toBe('answered');
    expect(s.components.find((c) => c.key === 'land')!.state).toEqual({ kind: 'amount', paise: 15000000 });
    expect(computeTotal(s).status).toBe('pending');
  });

  it('the message to the agency asks each merged question once', () => {
    const msg = buildAskMessage(newSession(load('quote-a')))!;
    expect(msg.match(/land package price/g)).toHaveLength(1);
    expect(msg.match(/train tickets/g)).toHaveLength(1);
  });
});
