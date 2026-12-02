/**
 * edge-inputs.test.ts – R2.1 to R2.5 and R2.7: amount parsing, headline parsing,
 * occupancy variants, the zero-ghost quote, Séance edge cases, and privacy of the
 * message to the agency.
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { parseAmount, formatINRExact, formatINR, MAX_AMOUNT_PAISE } from '../src/money.js';
import { parseHeadline } from '../src/headline.js';
import { parseOccupancy } from '../src/occupancy.js';
import { ruleOccupancy } from '../src/rules.js';
import type { ExtractionResultShape } from '../src/rules.js';
import { resetGhostCounter } from '../src/ghost.js';
import {
  newSession, computeTotal, buildAskMessage, answerGhost, parseRupees,
} from '../src/session.js';
import type { Extraction } from '../src/session.js';
import { buildSeance, headlineFor } from '../src/seance.js';
import type { QuoteIn } from '../src/seance.js';
import { scrubPersonal, hasPersonalData } from '../src/privacy.js';

beforeEach(() => resetGhostCounter());

const paise = (s: string): number | null => {
  const r = parseAmount(s);
  return r.ok ? r.paise : null;
};

// ── R2.1 amounts ──────────────────────────────────────────────────────────────

describe('R2.1 parseAmount', () => {
  it.each([
    ['150000', 15_000_000],
    ['1,50,000', 15_000_000],
    ['150,000', 15_000_000],
    ['1.5 lakh', 15_000_000],
    ['1.5L', 15_000_000],
    ['1.5l', 15_000_000],
    ['1.5 lakhs', 15_000_000],
    ['2 lac', 20_000_000],
    ['150k', 15_000_000],
    ['150 K', 15_000_000],
    ['1.5 cr', 150_000_000_0],
    ['₹1,50,000/-', 15_000_000],
    ['₹ 1,50,000 /-', 15_000_000],
    ['Rs. 150000', 15_000_000],
    ['Rs.150000', 15_000_000],
    ['Rs 150000', 15_000_000],
    ['INR 150000', 15_000_000],
    ['inr150000', 15_000_000],
    ['  150000  ', 15_000_000],
    ['1500.50', 150_050],
    ['₹1,500.5', 150_050],
    ['0.5k', 50_000],
    ['1.25 lakh', 12_500_000],
  ])('reads %j as %i paise', (input, expected) => {
    expect(paise(input)).toBe(expected);
  });

  it.each([
    ['-150000', /negative/i],
    ['−5000', /negative/i],
    ['(5000)', /could not read|negative/i],
    ['₹-5000', /negative|could not read/i],
    ['¥150000', /rupees/i],
    ['$1500', /rupees/i],
    ['€1,500', /rupees/i],
    ['150000 yen', /rupees/i],
    ['USD 1500', /rupees/i],
    ['₹5000 ¥100', /rupees/i],
    ['', /enter an amount/i],
    ['   ', /enter an amount/i],
    ['abc', /could not read/i],
    ['lakh', /could not read/i],
    ['₹', /could not read/i],
    ['1.2.3', /could not read/i],
    ['1,5,0,000', /could not read/i],
    ['12,34', /could not read/i],
    ['1,50,000 lakh', /could not read/i],
    ['1500.505', /two decimal/i],
    ['1.2345 lakh', null],
    ['999999999999999999', /too large/i],
  ])('rejects %j with a message', (input, message) => {
    const r = parseAmount(input);
    if (message === null) return expect(r.ok).toBe(true);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.message).toMatch(message);
  });

  it('never converts a foreign amount', () => {
    for (const s of ['¥15000', '$150', '€150', '£150', 'JPY 15000']) expect(paise(s)).toBeNull();
  });

  it('parseRupees stays a thin wrapper: whole rupees, null when unreadable', () => {
    expect(parseRupees('1,30,329')).toBe(13_032_900);
    expect(parseRupees('1.5 lakh')).toBe(15_000_000);
    expect(parseRupees('abc')).toBeNull();
    expect(parseRupees('')).toBeNull();
    expect(parseRupees('-5')).toBeNull();
  });

  it('formatINRExact keeps the paise', () => {
    expect(formatINRExact(13_032_900)).toBe('₹1,30,329');
    expect(formatINRExact(150_050)).toBe('₹1,500.50');
    expect(formatINRExact(5)).toBe('₹0.05');
    expect(formatINRExact(0)).toBe('₹0');
    expect(() => formatINRExact(-1)).toThrow();
    expect(() => formatINRExact(1.5)).toThrow();
  });

  it('property: parse(format(x)) == x for any valid paise', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: MAX_AMOUNT_PAISE }), (x) => {
        expect(paise(formatINRExact(x))).toBe(x);
      }),
      { numRuns: 500 },
    );
  });

  it('property: parse(String(rupees)) and the grouped form agree', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 100_000_000_000 }), (r) => {
        expect(paise(String(r))).toBe(r * 100);
        expect(paise(formatINR(r * 100))).toBe(r * 100);
        expect(paise(`Rs. ${r}`)).toBe(r * 100);
        expect(paise(`₹${r}/-`)).toBe(r * 100);
      }),
      { numRuns: 300 },
    );
  });

  it('property: k and lakh forms are exact integer arithmetic', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 99_999 }), (n) => {
        expect(paise(`${n}k`)).toBe(n * 100_000);
        expect(paise(`${n} lakh`)).toBe(n * 10_000_000);
        expect(paise(`${n}.5 lakh`)).toBe(n * 10_000_000 + 5_000_000);
      }),
      { numRuns: 200 },
    );
  });

  it('property: garbage never parses; text with no digit is never an amount (in particular never 0)', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (s) => {
        const r = parseAmount(s);
        if (r.ok) {
          expect(/\d/.test(s)).toBe(true);
          expect(Number.isInteger(r.paise)).toBe(true);
          expect(r.paise).toBeGreaterThanOrEqual(0);
        }
      }),
      { numRuns: 1000 },
    );
    fc.assert(
      fc.property(fc.stringOf(fc.constantFrom('a', 'b', ' ', '₹', ',', '.', '/', '-', 'k', 'L', 'x', 'Rs', 'INR')), (s) => {
        expect(parseAmount(s).ok).toBe(false);
      }),
      { numRuns: 500 },
    );
  });

  it('property: a foreign currency mark always rejects, a leading minus always rejects', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 1_000_000 }), fc.constantFrom('¥', '$', '€', '£'), (n, sym) => {
        expect(paise(`${sym}${n}`)).toBeNull();
        expect(paise(`${n}${sym}`)).toBeNull();
        expect(paise(`-${n}`)).toBeNull();
        expect(paise(`-₹${n}`)).toBeNull();
      }),
      { numRuns: 200 },
    );
  });
});

// ── R2.2 headlines ────────────────────────────────────────────────────────────

describe('R2.2 parseHeadline', () => {
  it.each([
    ['₹1,30,329/-', 13_032_900, 'unknown'],
    ['₹1,30,329 /person', 13_032_900, 'per-person'],
    ['₹1,36,654 / person', 13_665_400, 'per-person'],
    ['Rs 1,30,329 per person', 13_032_900, 'per-person'],
    ['Rs. 1,30,329 per adult', 13_032_900, 'per-person'],
    ['INR 1.3 lakh pp', 13_000_000, 'per-person'],
    ['₹65,000 each', 6_500_000, 'per-person'],
    ['₹2,60,658 per couple', 26_065_800, 'per-couple'],
    ['₹2,60,658 for 2 adults', 26_065_800, 'per-couple'],
    ['INR 2.6 lakh for the couple', 26_000_000, 'per-couple'],
    ['Total ₹2,65,659', 26_565_900, 'total'],
    ['Grand total: Rs 4,32,455', 43_245_500, 'total'],
  ])('%j → %i paise, %s', (text, p, basis) => {
    expect(parseHeadline(text)).toMatchObject({ paise: p, basis, currency: 'INR' });
  });

  it('a per-couple price is never halved', () => {
    const h = parseHeadline('₹2,60,658 per couple')!;
    expect(h.paise).toBe(26_065_800);
    expect(h.paise).not.toBe(13_032_900);
  });

  it('reads the currency and returns null without a marker', () => {
    expect(parseHeadline('¥250,000 per person')).toMatchObject({ currency: 'JPY', paise: 25_000_000 });
    expect(parseHeadline('$1,500 per person')).toMatchObject({ currency: 'USD' });
    expect(parseHeadline('1,30,329 per person')).toBeNull();
    expect(parseHeadline('')).toBeNull();
    expect(parseHeadline('Price on request')).toBeNull();
  });

  it('property: the amount is the same whatever the wording around it', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 100_000_000 }), fc.constantFrom('', ' per person', ' per couple', ' total', ' pp', '/-'), (r, tail) => {
        const h = parseHeadline(`₹${formatINR(r * 100).slice(1)}${tail}`);
        expect(h?.paise).toBe(r * 100);
      }),
      { numRuns: 200 },
    );
  });
});

// ── R2.3 occupancy ────────────────────────────────────────────────────────────

function party(travellers: string, roomType: string): ExtractionResultShape {
  return {
    header: { travellers, roomType, inclusions: [], headline: '₹1,00,000 per person' },
    pricedLines: [],
    terms: { exclusions: [], surcharges: [] },
  };
}

describe('R2.3 occupancy variants', () => {
  it('parses adults, children, infants and sharing', () => {
    expect(parseOccupancy('2 Adults', '1 Double Bed')).toMatchObject({ adults: 2, children: 0, infants: 0, sharing: 'double', sharesRoom: true });
    expect(parseOccupancy('1 Adult', 'Single Room')).toMatchObject({ adults: 1, sharing: 'single', sharesRoom: false });
    expect(parseOccupancy('3 Adults', 'Triple Room')).toMatchObject({ adults: 3, sharing: 'triple' });
    expect(parseOccupancy('2 Adults, 1 Child (6 yrs)', 'Family Room')).toMatchObject({ adults: 2, children: 1, sharing: 'family' });
    expect(parseOccupancy('2 Adults + 1 Infant', '')).toMatchObject({ adults: 2, infants: 1 });
    expect(parseOccupancy('Couple', '')).toMatchObject({ adults: 2 });
    expect(parseOccupancy('Solo traveller', '')).toMatchObject({ adults: 1 });
    expect(parseOccupancy('Two adults', '')).toMatchObject({ adults: 2 });
    expect(parseOccupancy('', '')).toMatchObject({ adults: null });
  });

  it('1 adult in a single room: no shared-room ghost', () => {
    expect(ruleOccupancy(party('1 Adult', 'Single Room'))).toEqual([]);
    expect(ruleOccupancy(party('1 Adult', ''))).toEqual([]);
    expect(ruleOccupancy(party('Solo traveller', 'Standard Room'))).toEqual([]);
  });

  it('2 adults sharing: the existing shared-room ghost, unchanged', () => {
    const g = ruleOccupancy(party('2 Adults', '1 Double Bed'));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'occupancy', sourceText: '2 Adults, 1 Double Bed' });
    expect(g[0]!.reason).toContain('priced for 2 people');
    expect(g[0]!.rule).toBeUndefined();
  });

  it('3 adults: triple sharing', () => {
    const g = ruleOccupancy(party('3 Adults', 'Triple Room'));
    expect(g).toHaveLength(1);
    expect(g[0]!.reason).toContain('3 people in triple sharing');
    expect(g[0]!.reason).toContain('do not halve');
  });

  it('adults plus a child: a second ghost asks for child pricing, with no amount of its own', () => {
    const g = ruleOccupancy(party('2 Adults, 1 Child (6 yrs)', 'Family Room'));
    expect(g).toHaveLength(2);
    const child = g.find((x) => x.rule === 'R2.3')!;
    expect(child.category).toBe('occupancy');
    expect(child.sourceText).toBe('1 Child (6 yrs)');
    expect(child.question).toMatch(/child or infant priced/i);
    expect(`${child.reason} ${child.question}`).not.toMatch(/[₹¥$]/);
    expect(child.componentKey).toBeNull();
  });

  it('adults plus an infant: asks for infant pricing', () => {
    const g = ruleOccupancy(party('2 Adults + 1 Infant', '1 Double Bed'));
    expect(g.find((x) => x.rule === 'R2.3')!.sourceText).toMatch(/infant/i);
  });

  it('1 adult with a child still asks about the child, not about sharing', () => {
    const g = ruleOccupancy(party('1 Adult, 1 Child', 'Single Room'));
    expect(g.map((x) => x.rule)).toEqual(['R2.3']);
  });

  it('keeps the old contract: explicit double or twin wording still raises the ghost for one adult', () => {
    expect(ruleOccupancy(party('1 Adult', 'Twin Sharing'))).toHaveLength(1);
    expect(ruleOccupancy(party('1 Adult', '1 Double Bed'))).toHaveLength(1);
  });

  it('the answer to the shared-room ghost leaves the child ghost open', () => {
    const ex = { ...party('2 Adults, 1 Child', '1 Double Bed'), candidateGhosts: [], itinerary: [] } as unknown as Extraction;
    const s = newSession(ex);
    const shared = s.ghosts.find((g) => g.category === 'occupancy' && g.rule === undefined)!;
    const child = s.ghosts.find((g) => g.rule === 'R2.3')!;
    const after = answerGhost(s, shared.id, { kind: 'amount', paise: 10_000_000 });
    expect(after.ghosts.find((g) => g.id === child.id)!.status).toBe('open');
  });
});

// ── R2.4 zero ghosts ──────────────────────────────────────────────────────────

/** A one-traveller quote that raises no ghost: insurance, flights and the visa process are all stated. */
function cleanQuote(over: Partial<Extraction> = {}): Extraction {
  return {
    header: { travellers: '1 Adult', roomType: 'Single Room', inclusions: ['Hotels', 'Flights', 'Travel insurance'], headline: 'Quote total below' },
    pricedLines: [
      { label: 'Land Cost (INR)', amountAsWritten: '₹1,00,000' },
      { label: 'GST (5%)', amountAsWritten: '₹5,000' },
      { label: 'TCS (2%)', amountAsWritten: '₹2,000' },
      { label: 'Total Cost (INR)', amountAsWritten: '₹1,07,000' },
    ],
    terms: { exclusions: [], surcharges: [] },
    candidateGhosts: [],
    itinerary: [],
    ...over,
  } as Extraction;
}

describe('R2.4 zero-ghost quote', () => {
  it('has no ghosts, a ledger, and a total computed from the quoted amounts', () => {
    const s = newSession(cleanQuote());
    expect(s.ghosts).toEqual([]);
    expect(s.components.map((c) => c.key)).toEqual(['land', 'gst', 'tcs']);
    expect(s.components.every((c) => c.state.kind === 'amount')).toBe(true);
    expect(computeTotal(s)).toEqual({ status: 'complete', totalPaise: 10_700_000, tcs: 200_000 });
    expect(buildAskMessage(s)).toBeNull();
  });

  it('stays pending when a part is not stated (unknown is never zero)', () => {
    const ex = cleanQuote({ pricedLines: [{ label: 'GST (5%)', amountAsWritten: '₹5,000' }, { label: 'TCS (2%)', amountAsWritten: '₹2,000' }] });
    const s = newSession(ex);
    expect(s.components.find((c) => c.key === 'land')!.state.kind).toBe('unknown');
    expect(computeTotal(s)).toEqual({ status: 'pending', unknownKeys: ['land'] });
  });

  it('takes nothing when the parts do not add up to the quote’s own total', () => {
    const ex = cleanQuote({
      pricedLines: [
        { label: 'Land Cost (INR)', amountAsWritten: '₹1,00,000' },
        { label: 'GST (5%)', amountAsWritten: '₹5,000' },
        { label: 'TCS (2%)', amountAsWritten: '₹2,000' },
        { label: 'Total Cost (INR)', amountAsWritten: '₹1,20,000' },
      ],
    });
    const s = newSession(ex);
    expect(s.components.every((c) => c.state.kind === 'unknown')).toBe(true);
    expect(computeTotal(s).status).toBe('pending');
  });

  it('an unreadable amount stays unknown, never zero', () => {
    const s = newSession(cleanQuote({ pricedLines: [{ label: 'Land Cost (INR)', amountAsWritten: '—' }] }));
    expect(s.components.find((c) => c.key === 'land')!.state.kind).toBe('unknown');
  });

  it('a quote with no priced lines at all does not crash and keeps a ledger line', () => {
    const s = newSession(cleanQuote({ pricedLines: [] }));
    expect(s.ghosts).toEqual([]);
    expect(s.components).toHaveLength(1);
    expect(computeTotal(s).status).toBe('pending');
  });

  it('a two-traveller quote is never seeded: the shared price is not a solo price', () => {
    const s = newSession(cleanQuote({ header: { travellers: '2 Adults', roomType: 'Single Room', inclusions: ['Flights', 'Travel insurance'], headline: 'x' } }));
    expect(s.components.find((c) => c.key === 'land')!.state.kind).toBe('unknown');
  });

  it('the real quotes (two adults) are unchanged: nothing is seeded', () => {
    for (const n of ['quote-a', 'quote-b', 'quote-c']) {
      const s = newSession(JSON.parse(readFileSync(`fixtures/${n}.json`, 'utf8')) as Extraction);
      expect(s.components.every((c) => c.state.kind === 'unknown')).toBe(true);
      expect(computeTotal(s).status).toBe('pending');
    }
  });
});

// ── R2.5 Séance ───────────────────────────────────────────────────────────────

const load = (n: string): Extraction & QuoteIn => JSON.parse(readFileSync(`fixtures/${n}.json`, 'utf8')) as Extraction & QuoteIn;
const A = load('quote-a');
const B = load('quote-b');
const C = load('quote-c');

describe('R2.5 Séance edge cases', () => {
  it('A against B is unchanged: like for like, no warnings', () => {
    const s = buildSeance(A, B);
    expect(s.warnings).toEqual([]);
    expect(s.likeForLike).toBe(true);
    expect(s.identical).toBe(false);
    expect(s.basis).toBe('per-person');
    expect(s.summary.headline).toBe('Quote B is ₹6,325 per person cheaper. Here is what vanished.');
  });

  it('a quote against itself says the two are identical', () => {
    for (const q of [A, B, C]) {
      const s = buildSeance(q, q);
      expect(s.identical).toBe(true);
      expect(s.summary.headline).toBe('These two quotes are identical.');
      expect(s.summary.sentences).toEqual(['Nothing vanished, moved or changed, and the headline price is the same.']);
      expect(s.diff.items).toEqual([]);
      expect(s.questions).toEqual([]);
      expect(s.differencePaise).toBe(0);
    }
  });

  it('same itinerary but another price is not identical', () => {
    const s = buildSeance(A, { ...A, header: { ...A.header, headline: '₹1,30,000 / person' } });
    expect(s.identical).toBe(false);
    expect(s.summary.headline).toMatch(/cheaper/);
  });

  it('6 nights against 8 nights warns that the difference is not like for like', () => {
    const s = buildSeance(A, C);
    expect(s.likeForLike).toBe(false);
    expect(s.warnings.join(' ')).toMatch(/6 nights and Quote B is 8 nights/);
    expect(s.warnings.join(' ')).toMatch(/not like for like/);
    expect(s.summary.headline).toMatch(/not like for like/);
    expect(s.summary.headline).not.toMatch(/Quote B is .* cheaper/);
    expect(s.summary.sentences.join(' ')).not.toMatch(/You save/);
    expect(s.identical).toBe(false);
  });

  it('different traveller counts warn too', () => {
    const three = { ...B, header: { ...B.header, travellers: '3 Adults' } };
    const s = buildSeance(A, three);
    expect(s.likeForLike).toBe(false);
    expect(s.warnings.join(' ')).toMatch(/2 Adults and Quote B for 3 Adults/);
  });

  it('different currencies refuse to compute a difference and never convert', () => {
    const yen = { ...B, header: { ...B.header, headline: '¥250,000 per person' } };
    const s = buildSeance(A, yen);
    expect(s.differencePaise).toBeNull();
    expect(s.diff.totalDifferencePaise).toBeNull();
    expect(s.warnings.join(' ')).toMatch(/INR and Quote B is in JPY/);
    expect(s.warnings.join(' ')).toMatch(/never converts/);
    expect(s.summary.headline).toMatch(/different currencies/);
    expect(s.identical).toBe(false);
  });

  it('per person against per couple refuses to compare, and never halves', () => {
    const couple = { ...B, header: { ...B.header, headline: '₹2,60,658 per couple' } };
    const s = buildSeance(A, couple);
    expect(s.differencePaise).toBeNull();
    expect(s.warnings.join(' ')).toMatch(/per person and Quote B states its price per couple/);
    expect(s.warnings.join(' ')).toMatch(/never halves or doubles/);
  });

  it('two per-couple headlines compare and say so', () => {
    const a = { ...A, header: { ...A.header, headline: '₹2,73,308 per couple' } };
    const b = { ...B, header: { ...B.header, headline: '₹2,60,658 per couple' } };
    const s = buildSeance(a, b);
    expect(s.differencePaise).toBe(1_265_000);
    expect(s.summary.headline).toBe('Quote B is ₹12,650 per couple cheaper. Here is what vanished.');
    expect(s.summary.sentences).toContain('You save ₹12,650 on the price for the couple.');
  });

  it('a missing headline still compares the itineraries', () => {
    const s = buildSeance(A, { ...B, header: { ...B.header, headline: '' } });
    expect(s.differencePaise).toBeNull();
    expect(s.diff.items.length).toBeGreaterThan(0);
  });

  it('headlineFor keeps its old two-argument behaviour', () => {
    expect(headlineFor(632_500, true)).toBe('Quote B is ₹6,325 per person cheaper. Here is what vanished.');
    expect(headlineFor(-100, false)).toBe('Quote B is ₹1 per person dearer. Here is what changed.');
    expect(headlineFor(null, false)).toMatch(/no comparable headline/);
  });

  it('property: the difference is only ever shown for the same currency and basis', () => {
    const heads = ['₹1,00,000 per person', '₹2,00,000 per couple', '¥100,000 per person', '₹1,50,000 total', '₹1,00,000'];
    fc.assert(
      fc.property(fc.constantFrom(...heads), fc.constantFrom(...heads), (x, y) => {
        const s = buildSeance({ ...A, header: { ...A.header, headline: x } }, { ...B, header: { ...B.header, headline: y } });
        const hx = parseHeadline(x)!;
        const hy = parseHeadline(y)!;
        const comparable = hx.currency === 'INR' && hy.currency === 'INR' && (hx.basis === hy.basis || hx.basis === 'unknown' || hy.basis === 'unknown');
        expect(s.differencePaise !== null).toBe(comparable);
      }),
    );
  });
});

// ── R2.7 privacy ──────────────────────────────────────────────────────────────

describe('R2.7 the message to the agency carries no personal data', () => {
  it('scrubs e-mail, phone, web address, ids and names', () => {
    expect(scrubPersonal('Write to ravi.kumar@example.com for help')).toBe('Write to … for help');
    expect(scrubPersonal('Call +91 98765 43210 now')).toBe('Call … now');
    expect(scrubPersonal('Call 044-2345-6789 today')).toBe('Call … today');
    expect(scrubPersonal('See www.example-travel.in/offers for terms')).toBe('See … for terms');
    expect(scrubPersonal('Passport N1234567 attached')).toBe('Passport … attached');
    expect(scrubPersonal('PAN ABCDE1234F')).toBe('PAN …');
    expect(scrubPersonal('Prepared for Mr. Ravi Kumar, 2 Adults')).toBe('Prepared for …, 2 Adults');
    expect(scrubPersonal('Passenger: Ravi Kumar, 2 Adults')).toBe('…, 2 Adults');
  });

  it('keeps amounts, times, dates and ordinary wording', () => {
    for (const s of [
      '₹1,36,654 / person',
      'Visa Cost :: 5,000',
      'pickup times between 22:00 hrs-07:29 hrs',
      'Land Part - 25% Cancel Charges Before 20 Days of Travel',
      'payable of 15,000 yen per hour',
      'Travel on 2026-03-14 or 14-03-2026',
      'Sri Lanka stopover',
      'Total Cost (INR) ₹2,78,308',
      'Rs. 12345678901',
    ]) {
      expect(scrubPersonal(s)).toBe(s);
      expect(hasPersonalData(s)).toBe(false);
    }
  });

  it('a ghost question that quotes a line with a phone number or e-mail is cleaned in the message', () => {
    const ex = cleanQuote({
      header: { travellers: '1 Adult', roomType: 'Single Room', inclusions: ['Flights', 'Travel insurance'], headline: 'x' },
      pricedLines: [],
      terms: { exclusions: ['Airfare unless mentioned. Contact ravi.kumar@example.com or +91 98765 43210 for help.'], surcharges: [] },
      candidateGhosts: [
        { category: 'excluded', sourceText: 'Airfare unless mentioned. Contact ravi.kumar@example.com or +91 98765 43210 for help.', sliceIndex: 0 },
      ],
    });
    const s = newSession(ex);
    const msg = buildAskMessage(s, ['Please confirm “Mr. Ravi Kumar, +91 98765 43210”?'])!;
    expect(msg).toBeTruthy();
    expect(msg).not.toMatch(/@/);
    expect(msg).not.toMatch(/\d{5}\s?\d{5}/);
    expect(msg).not.toMatch(/Ravi|Kumar/);
    expect(hasPersonalData(msg)).toBe(false);
  });

  it('the message for the real quotes is unchanged by scrubbing', () => {
    for (const n of ['quote-a', 'quote-b', 'quote-c']) {
      const msg = buildAskMessage(newSession(load(n)))!;
      expect(hasPersonalData(msg)).toBe(false);
      expect(msg).toContain('Hello, thank you for the quote. I am travelling alone');
    }
  });

  it('property: no phone number, e-mail or URL survives scrubbing', () => {
    const phone = fc.stringOf(fc.constantFrom(...'0123456789'), { minLength: 10, maxLength: 12 });
    // A number right after a whole-word currency marker ("Rs 9876543210", "INR", ₹, ¥) is money by
    // design and is kept, so the generator must not end the noise with one.
    const endsWithCurrency = (t: string): boolean => /(?:₹|¥|(?<![\p{L}\d])(?:rs\.?|inr))\s*$/iu.test(t);
    fc.assert(
      fc.property(
        fc.string({ maxLength: 20 }).filter((t) => !/[\d@]/.test(t) && !endsWithCurrency(t)),
        phone,
        fc.constantFrom('', '+91 ', '+81-'),
        (noise, digits, cc) => {
          const out = scrubPersonal(`${noise} ${cc}${digits} ${noise}`);
          expect(out).not.toContain(digits);
          const mail = scrubPersonal(`${noise} a${digits}@mail.example.com ${noise}`);
          expect(mail).not.toContain('@');
        },
      ),
      // Fixed seed: the same inputs on every run, so the test cannot flake.
      { numRuns: 500, seed: 20261202 },
    );
    // The case the generator found: a word that merely ends in "rs" is not a currency marker.
    expect(scrubPersonal('yours 9876543210')).not.toContain('9876543210');
    expect(scrubPersonal('Rs 9876543210')).toBe('Rs 9876543210');
  });

  it('property: scrubbing is idempotent', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), (t) => {
        const once = scrubPersonal(t);
        expect(scrubPersonal(once)).toBe(once);
      }),
      { numRuns: 300 },
    );
  });
});
