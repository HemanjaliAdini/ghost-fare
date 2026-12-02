import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import {
  newSession, answerGhost, answerComponent, computeTotal, buildAskMessage, openGhosts, parseRupees,
  type Extraction,
} from '../src/lib/model.js';
import { findPlacement, placeSources, firstPlacement, unplacedByPage, glyphSide, type PageWords, type Placement } from '../src/lib/match.js';

const load = (n: string): Extraction => JSON.parse(readFileSync(`fixtures/${n}.json`, 'utf8')) as Extraction;
const words = (q: string): PageWords[] => JSON.parse(readFileSync(`apps/web/public/samples/${q}/words.json`, 'utf8')) as PageWords[];

describe('session', () => {
  const ex = load('quote-a');

  it('starts pending with open ghosts, never zero', () => {
    const s = newSession(ex);
    expect(computeTotal(s).status).toBe('pending');
    expect(openGhosts(s).length).toBeGreaterThan(10);
  });

  it('is complete only when every component is answered', () => {
    let s = newSession(ex);
    for (const c of s.components.slice(0, -1)) s = answerComponent(s, c.key, { kind: 'amount', paise: 100 });
    expect(computeTotal(s).status).toBe('pending');
    const last = s.components[s.components.length - 1]!;
    s = answerComponent(s, last.key, { kind: 'included' });
    const t = computeTotal(s);
    expect(t.status).toBe('complete');
    if (t.status === 'complete') expect(t.totalPaise).toBe((s.components.length - 1) * 100);
  });

  it('land answer replaces, never adds (rule 5)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1e8 }), fc.integer({ min: 1, max: 1e8 }), (a, b) => {
        let s = newSession(ex);
        for (const c of s.components) if (c.key !== 'land') s = answerComponent(s, c.key, { kind: 'included' });
        s = answerComponent(s, 'land', { kind: 'amount', paise: a });
        s = answerComponent(s, 'land', { kind: 'amount', paise: b });
        const t = computeTotal(s);
        return t.status === 'complete' && t.totalPaise === b;
      }),
    );
  });

  it('answering a ghost updates its component once and fades siblings', () => {
    let s = newSession(ex);
    const legs = s.ghosts.filter((g) => g.category === 'missing-leg' && g.componentKey === 'tickets');
    expect(legs).toHaveLength(1); // the two Shinkansen pickups are one merged ghost
    expect(legs[0]!.sources.length).toBeGreaterThan(1);
    s = answerGhost(s, legs[0]!.id, { kind: 'amount', paise: 500000 });
    expect(s.ghosts.filter((g) => g.componentKey === 'tickets').every((g) => g.status === 'answered')).toBe(true);
    expect(s.components.find((c) => c.key === 'tickets')?.state).toEqual({ kind: 'amount', paise: 500000 });
  });

  it('"still unclear" keeps the ghost open and the total pending', () => {
    let s = newSession(ex);
    const g = s.ghosts.find((x) => x.componentKey === 'land')!;
    s = answerGhost(s, g.id, { kind: 'unclear' });
    expect(s.ghosts.find((x) => x.id === g.id)?.status).toBe('open');
    expect(computeTotal(s).status).toBe('pending');
  });

  it('ask message lists only open price-affecting ghosts, one question per component', () => {
    let s = newSession(ex);
    const msg = buildAskMessage(s)!;
    expect(msg).toMatch(/solo|one adult/i);
    expect(msg).not.toMatch(/get back if I cancelled/); // refund-risk is not price-affecting
    expect(msg.match(/land package price/g)?.length).toBe(1);
    for (const g of s.ghosts.filter((x) => x.priceAffecting)) s = answerGhost(s, g.id, { kind: 'included' });
    expect(buildAskMessage(s)).toBeNull();
  });

  it('parses rupees to paise and rejects junk', () => {
    expect(parseRupees('1,30,329')).toBe(13032900);
    expect(parseRupees('abc')).toBeNull();
    expect(parseRupees('')).toBeNull();
  });
});

describe('placement on sample pages', () => {
  it('places most ghosts of quote A on the page wording', () => {
    const s = newSession(load('quote-a'));
    const w = words('quote-a');
    const placed = s.ghosts.filter((g) => g.sources.some((x) => findPlacement(x.text, w, x.pageHint) !== null));
    expect(placed.length / s.ghosts.length).toBeGreaterThan(0.6);
  });

  it('a merged ghost gets one placement per source, and a marker on each source that was found', () => {
    const s = newSession(load('quote-a'));
    const w = words('quote-a');
    const occ = s.ghosts.find((g) => g.category === 'occupancy')!;
    const placed = placeSources(occ.sources, w);
    expect(placed).toHaveLength(3);
    expect(placed.filter((p) => p !== null).length).toBeGreaterThanOrEqual(2);
    // The three wordings sit in different places on the quote.
    const spots = new Set(placed.filter((p): p is Placement => p !== null).map((p) => `${p.page}:${Math.round(p.rects[0]!.y0)}`));
    expect(spots.size).toBe(placed.filter((p) => p !== null).length);
    expect(firstPlacement([null, ...placed])).toBe(placed.find((p) => p !== null));
    expect(firstPlacement([null, null])).toBeNull();
  });

  it('returns null for wording that is not on the page', () => {
    expect(findPlacement('zebra quantum helicopter', words('quote-a'))).toBeNull();
  });
});

describe('sample words.json redaction', () => {
  type RedactedPage = PageWords & { redacted: { x0: number; y0: number; x1: number; y1: number }[] };
  const files = ['quote-a', 'quote-b', 'quote-c'];
  const load2 = (q: string): RedactedPage[] => words(q) as RedactedPage[];

  for (const q of files) {
    it(`${q}: has more than 100 words`, () => {
      const n = load2(q).reduce((a, p) => a + p.words.length, 0);
      expect(n).toBeGreaterThan(100);
    });

    it(`${q}: no URL, email, @ or 10+ digit run`, () => {
      for (const p of load2(q)) {
        for (const w of p.words) {
          expect(w.t, `page ${p.page}`).not.toMatch(/http|www|\.com|@/i);
          expect(w.t.replace(/[\s,.\-+()]/g, ''), `page ${p.page}`).not.toMatch(/\d{10,}/);
        }
      }
    });

    it(`${q}: no word box overlaps a redacted box`, () => {
      for (const p of load2(q)) {
        expect(Array.isArray(p.redacted)).toBe(true);
        for (const r of p.redacted)
          for (const w of p.words) {
            const hit = w.x0 < r.x1 && w.x1 > r.x0 && w.y0 < r.y1 && w.y1 > r.y0;
            expect(hit, `page ${p.page}`).toBe(false);
          }
      }
    });
  }
});

describe('ghost pinning', () => {
  const pl = (page: number): Placement => ({ page, rects: [], score: 1 });

  it('a placed ghost is never pinned as not found (any page, any hint)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ hint: fc.option(fc.integer({ min: -2, max: 12 }), { nil: null }), placed: fc.option(fc.integer({ min: 0, max: 6 }), { nil: null }) }), { maxLength: 30 }),
        fc.integer({ min: 1, max: 7 }),
        (specs, pageCount) => {
          const ghosts = specs.map((s, i) => ({ id: `g${i}`, pageHint: s.hint }));
          const placements = new Map<string, Placement | null>(specs.map((s, i) => [`g${i}`, s.placed === null ? null : pl(s.placed)]));
          const pinned = unplacedByPage(ghosts, placements, pageCount);
          const all = [...pinned.values()].flat();
          expect(new Set(all).size).toBe(all.length); // listed once
          specs.forEach((s, i) => expect(all.includes(`g${i}`)).toBe(s.placed === null)); // exactly the unplaced ones
          for (const page of pinned.keys()) expect(page >= 0 && page < pageCount).toBe(true);
        },
      ),
    );
  });

  it('Quote A: every ghost is either placed on a page or pinned, never both', () => {
    for (const q of ['quote-a', 'quote-b', 'quote-c']) {
      const s = newSession(load(q));
      const w = words(q);
      const placements = new Map(s.ghosts.map((g) => [g.id, firstPlacement(placeSources(g.sources, w))] as const));
      const pinned = new Set([...unplacedByPage(s.ghosts, placements, w.length).values()].flat());
      for (const g of s.ghosts) expect(pinned.has(g.id), `${q}: ${g.sourceText}`).toBe(placements.get(g.id) === null);
    }
  });

  it('"1 Double Bed" is placed even when OCR drops the leading 1', () => {
    const s = newSession(load('quote-a'));
    const g = s.ghosts.find((x) => x.sources.some((y) => y.text === '1 Double Bed'))!;
    const src = g.sources.find((y) => y.text === '1 Double Bed')!;
    expect(findPlacement(src.text, words('quote-a'), src.pageHint)).not.toBeNull();
  });
});

describe('glyph placement', () => {
  const pages = words('quote-a');
  const sideFor = (text: string): string => {
    const pl = findPlacement(text, pages, 0)!;
    const pw = pages.find((p) => p.page === pl.page)!;
    return glyphSide(pl.rects[0]!, pw.words, pw.width);
  };

  it('"2 Adults" has the "Travelers" label directly above, so its glyph sits beside it', () => {
    expect(sideFor('2 Adults')).not.toBe('above');
  });

  it('the strip claim has "100% Customized Trip" above, so its glyph sits in the right margin of the line', () => {
    expect(sideFor('Transparent Pricing: No hidden costs.')).toBe('right');
  });

  it('a box with clear space above keeps its glyph above', () => {
    expect(glyphSide({ x0: 100, y0: 300, x1: 200, y1: 312 }, [], 825)).toBe('above');
  });

  it('never picks a side that has words when another side is clear', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ x: fc.integer({ min: 0, max: 800 }), y: fc.integer({ min: 0, max: 800 }) }), { maxLength: 30 }),
        (pts) => {
          const rect = { x0: 300, y0: 400, x1: 400, y1: 412 };
          const ws = pts.map((p) => ({ t: 'w', x0: p.x, y0: p.y, x1: p.x + 20, y1: p.y + 12 }));
          const side = glyphSide(rect, ws, 825);
          const mid = 406;
          const zone = {
            above: { x0: 300, y0: 320, x1: 380, y1: 400 },
            right: { x0: 400, y0: mid - 12, x1: 448, y1: mid + 12 },
            left: { x0: 252, y0: mid - 12, x1: 300, y1: mid + 12 },
          };
          const hit = (z: { x0: number; y0: number; x1: number; y1: number }): boolean =>
            ws.some((w) => !(w.x0 < rect.x1 && rect.x0 < w.x1 && w.y0 < rect.y1 && rect.y0 < w.y1) && w.x0 < z.x1 && z.x0 < w.x1 && w.y0 < z.y1 && z.y0 < w.y1);
          const anyClear = Object.values(zone).some((z) => !hit(z));
          if (anyClear) expect(hit(zone[side])).toBe(false);
        },
      ),
    );
  });
});
