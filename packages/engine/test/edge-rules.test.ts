/**
 * edge-rules.test.ts – R1.1 to R1.11: a positive and a negative case for each rule,
 * de-duplication against the existing rules, idempotence, and "no invented prices".
 * Quotes here are synthetic; the real quotes A, B and C are covered in the golden tests.
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import {
  ruleMealsBeyondBreakfast,
  ruleAttractionTickets,
  ruleLuggageOnBulletTrain,
  ruleBacktracking,
  ruleAccommodationTax,
  ruleTravelInsurance,
  ruleVisaProcess,
  ruleCashAndCard,
  rulePeakDates,
  ruleShoppingStops,
  ruleDisruptionRefund,
  applyEdgeRules,
  EDGE_RULES,
} from '../src/edge-rules.js';
import { applyRules } from '../src/rules.js';
import type { ExtractionResultShape } from '../src/rules.js';
import { resetGhostCounter } from '../src/ghost.js';
import { newSession, buildGhosts } from '../src/session.js';
import type { Extraction } from '../src/session.js';

beforeEach(() => resetGhostCounter());

type Item = { day: number; type: string; text: string };

function quote(o: {
  itinerary?: Item[];
  dayTitles?: Array<{ day: number; title: string }>;
  inclusions?: string[];
  exclusions?: string[];
  surcharges?: string[];
  cancellation?: string[];
  pricedLines?: Array<{ label: string; amountAsWritten: string }>;
  claims?: string[];
  headline?: string;
}): ExtractionResultShape {
  return {
    header: {
      travellers: '1 Adult',
      roomType: 'Single Room',
      inclusions: o.inclusions ?? ['Hotels', 'Transfers'],
      headline: o.headline ?? '₹1,00,000 per person',
    },
    pricedLines: o.pricedLines ?? [],
    terms: {
      exclusions: o.exclusions ?? [],
      surcharges: o.surcharges ?? [],
      ...(o.cancellation ? { cancellation: o.cancellation } : {}),
    },
    ...(o.claims ? { marketingClaims: o.claims } : {}),
    itinerary: o.itinerary ?? [],
    ...(o.dayTitles ? { dayTitles: o.dayTitles } : {}),
  };
}

const text = (g: { reason: string; question: string }): string => `${g.reason} ${g.question}`;

// ── R1.1 ──────────────────────────────────────────────────────────────────────

describe('R1.1 meals beyond breakfast', () => {
  const breakfasts: Item[] = [
    { day: 1, type: 'meal', text: 'Breakfast at Hotel' },
    { day: 2, type: 'meal', text: 'Breakfast at Hotel' },
  ];
  it('fires when only breakfast is listed', () => {
    const g = ruleMealsBeyondBreakfast(quote({ itinerary: breakfasts }));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'excluded', rule: 'R1.1', sourceText: 'Breakfast at Hotel' });
    expect(g[0]!.reason).toMatch(/^Lunches and dinners are not included/);
    expect(g[0]!.question).toMatch(/which meals/i);
  });
  it('fires when "meals as per itinerary" sits next to breakfast only', () => {
    const g = ruleMealsBeyondBreakfast(quote({ itinerary: [...breakfasts, { day: 1, type: 'meal', text: 'Meals as per itinerary' }] }));
    expect(g).toHaveLength(1);
  });
  it('does not fire when a lunch or dinner is listed', () => {
    expect(ruleMealsBeyondBreakfast(quote({ itinerary: [...breakfasts, { day: 2, type: 'meal', text: 'Dinner at Hotel' }] }))).toEqual([]);
  });
  it('does not fire when lunch or dinner is among the inclusions', () => {
    expect(ruleMealsBeyondBreakfast(quote({ itinerary: breakfasts, inclusions: ['Hotels', 'Lunch and dinner'] }))).toEqual([]);
  });
  it('does not fire when no meal is listed at all (nothing to judge)', () => {
    expect(ruleMealsBeyondBreakfast(quote({}))).toEqual([]);
  });
});

// ── R1.2 ──────────────────────────────────────────────────────────────────────

describe('R1.2 attraction tickets', () => {
  it('fires for a named attraction with no ticket wording', () => {
    const g = ruleAttractionTickets(quote({ itinerary: [{ day: 3, type: 'activity', text: 'Tokyo DisneySea' }] }));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'excluded', rule: 'R1.2', sourceText: 'Tokyo DisneySea' });
    expect(g[0]!.reason).toMatch(/^Entry tickets may be extra/);
  });
  it('makes one ghost per day for a group of activities', () => {
    const g = ruleAttractionTickets(
      quote({
        itinerary: [
          { day: 4, type: 'activity', text: 'Mt Fuji Day Tour - Hakone pirate ship cruise' },
          { day: 4, type: 'activity', text: 'Hakone ropeway - One way' },
          { day: 5, type: 'activity', text: 'Shirakawago day Tour' },
        ],
      }),
    );
    expect(g.map((x) => x.sourceText)).toEqual(['Mt Fuji Day Tour', 'Shirakawago day Tour']);
    expect(g[0]!.reason).toContain('Hakone ropeway');
  });
  it.each(['Tickets included', 'Ticket Included', 'Entry included', 'tickets are included', 'Included: entry fees'])(
    'does not fire when the item says "%s"',
    (phrase) => {
      expect(ruleAttractionTickets(quote({ itinerary: [{ day: 2, type: 'activity', text: `Skytree sky deck - ${phrase}` }] }))).toEqual([]);
    },
  );
  it('does not fire for a walk that is not an attraction', () => {
    expect(ruleAttractionTickets(quote({ itinerary: [{ day: 6, type: 'activity', text: 'Explore Dotonbori District' }] }))).toEqual([]);
  });
});

// ── R1.3 ──────────────────────────────────────────────────────────────────────

describe('R1.3 luggage on the bullet train', () => {
  const train: Item[] = [{ day: 4, type: 'transfer', text: 'Shinkansen pickup (Hotel → Station) | Private(Alphard x 1)' }];
  it('fires for a Shinkansen leg with no luggage wording', () => {
    const g = ruleLuggageOnBulletTrain(quote({ itinerary: train }));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'conditional-charge', rule: 'R1.3', sourceText: 'Shinkansen pickup (Hotel → Station)' });
    expect(g[0]!.question).toMatch(/luggage forwarding/i);
  });
  it('does not fire without a bullet-train leg', () => {
    expect(ruleLuggageOnBulletTrain(quote({ itinerary: [{ day: 1, type: 'transfer', text: 'Airport pick-up (Airport → Hotel)' }] }))).toEqual([]);
  });
  it.each(['Luggage forwarding between hotels included', 'Takkyubin luggage delivery', 'Porter service at stations'])(
    'does not fire when the quote says "%s"',
    (line) => {
      expect(ruleLuggageOnBulletTrain(quote({ itinerary: train, inclusions: ['Hotels', line] }))).toEqual([]);
    },
  );
  it('airline baggage in the exclusions is not luggage handling', () => {
    expect(ruleLuggageOnBulletTrain(quote({ itinerary: train, exclusions: ['Excess baggage charges.'] }))).toHaveLength(1);
  });
});

// ── R1.4 ──────────────────────────────────────────────────────────────────────

describe('R1.4 backtracking', () => {
  it('fires when the trip departs from a city it already left', () => {
    const g = ruleBacktracking(
      quote({
        dayTitles: [
          { day: 1, title: 'Arrival in Tokyo' },
          { day: 4, title: 'Transfer to Osaka' },
          { day: 7, title: 'Departure from Tokyo' },
        ],
      }),
    );
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'missing-leg', rule: 'R1.4', sourceText: 'Departure from Tokyo', componentKey: 'tickets' });
    expect(g[0]!.reason).toMatch(/^Return journey between cities is not priced/);
    expect(g[0]!.question).toContain('from Osaka back to Tokyo');
  });
  it('fires when the trip returns to a city mid-trip with no train that day', () => {
    const g = ruleBacktracking(
      quote({
        dayTitles: [
          { day: 1, title: 'Arrival in Tokyo' },
          { day: 3, title: 'Transfer to Osaka' },
          { day: 5, title: 'Return to Tokyo' },
          { day: 7, title: 'Departure from Tokyo' },
        ],
      }),
    );
    expect(g).toHaveLength(1);
    expect(g[0]!.sourceText).toBe('Return to Tokyo');
  });
  it('reads the cities from airport pick-up lines too', () => {
    const g = ruleBacktracking(
      quote({
        dayTitles: [{ day: 3, title: 'Transfer to Osaka' }],
        itinerary: [
          { day: 1, type: 'transfer', text: 'Tokyo Airport pick-up (Airport → Hotel) | Private' },
          { day: 6, type: 'transfer', text: 'Tokyo Airport pick-up (Hotel → Airport) | Private' },
        ],
      }),
    );
    expect(g).toHaveLength(1);
  });
  it('does not fire for a one-way trip (arrive Tokyo, leave from Osaka)', () => {
    expect(
      ruleBacktracking(
        quote({
          dayTitles: [
            { day: 1, title: 'Arrival in Tokyo' },
            { day: 6, title: 'Transfer to Osaka' },
            { day: 9, title: 'Departure from Osaka' },
          ],
        }),
      ),
    ).toEqual([]);
  });
  it('does not fire when the quote shows no cities', () => {
    expect(ruleBacktracking(quote({}))).toEqual([]);
  });
  it('does not fire on a day that already has a Shinkansen item (the missing ticket is the G2 ghost)', () => {
    expect(
      ruleBacktracking(
        quote({
          dayTitles: [
            { day: 1, title: 'Arrival in Tokyo' },
            { day: 4, title: 'Transfer to Osaka' },
            { day: 7, title: 'Departure from Tokyo' },
          ],
          itinerary: [{ day: 7, type: 'transfer', text: 'Shinkansen pickup (Station → Hotel)' }],
        }),
      ),
    ).toEqual([]);
  });
});

// ── R1.5 ──────────────────────────────────────────────────────────────────────

describe('R1.5 local accommodation tax', () => {
  const hotel: Item[] = [{ day: 1, type: 'hotel', text: 'Hotel Rose Garden Shinjuku or Similar' }];
  it('fires when hotels are listed and no tax is mentioned', () => {
    const g = ruleAccommodationTax(quote({ itinerary: hotel }));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'conditional-charge', rule: 'R1.5' });
    expect(g[0]!.reason).toMatch(/^Local accommodation tax may be charged at check-in/);
  });
  it('does not fire when there are no hotels, or only a check-out line', () => {
    expect(ruleAccommodationTax(quote({}))).toEqual([]);
    expect(ruleAccommodationTax(quote({ itinerary: [{ day: 7, type: 'hotel', text: 'Check out - 12:00 PM' }] }))).toEqual([]);
  });
  it.each(['city taxes', 'Accommodation tax is payable at the hotel', 'hotel tax'])('does not fire when the quote says "%s"', (w) => {
    expect(ruleAccommodationTax(quote({ itinerary: hotel, exclusions: [`Travel Insurance, ${w}, tips.`] }))).toEqual([]);
  });
});

// ── R1.6 ──────────────────────────────────────────────────────────────────────

describe('R1.6 travel insurance', () => {
  it('fires on the exact span when insurance is in the exclusions', () => {
    const g = ruleTravelInsurance(quote({ exclusions: ['Travel Insurance, city taxes, meals.'] }));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'excluded', rule: 'R1.6', sourceText: 'Travel Insurance' });
  });
  it('fires when insurance is not mentioned at all', () => {
    const g = ruleTravelInsurance(quote({}));
    expect(g).toHaveLength(1);
    expect(g[0]!.sourceText).toBe('Travel insurance not mentioned');
  });
  it('does not fire when insurance is an inclusion', () => {
    expect(ruleTravelInsurance(quote({ inclusions: ['Hotels', 'Travel insurance'] }))).toEqual([]);
  });
  it('does not fire when insurance is mentioned elsewhere and not excluded', () => {
    expect(ruleTravelInsurance(quote({ itinerary: [{ day: 1, type: 'other', text: 'Insurance desk briefing' }] }))).toEqual([]);
  });
});

// ── R1.7 ──────────────────────────────────────────────────────────────────────

describe('R1.7 visa process', () => {
  it('fires when visa is included, unpriced, and the process is not described', () => {
    const g = ruleVisaProcess(quote({ inclusions: ['Hotels', 'Visa'] }));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'tax-treatment', rule: 'R1.7', componentKey: 'visa', sourceText: 'Visa' });
    expect(text(g[0]!)).not.toMatch(/[₹¥$]|\d{3,}/);
  });
  it('does not fire when a priced visa line exists (ruleVisa covers it)', () => {
    expect(ruleVisaProcess(quote({ inclusions: ['Visa'], pricedLines: [{ label: 'Visa Cost', amountAsWritten: '5,000' }] }))).toEqual([]);
  });
  it('does not fire when the process is described', () => {
    expect(ruleVisaProcess(quote({ inclusions: ['Visa'], exclusions: ['Applicants must visit the application centre in person.'] }))).toEqual([]);
  });
  it('does not fire when visa is not included', () => {
    expect(ruleVisaProcess(quote({ inclusions: ['Hotels'] }))).toEqual([]);
  });
});

// ── R1.8 ──────────────────────────────────────────────────────────────────────

describe('R1.8 cash and card costs', () => {
  it('fires once for "personal expenses" in the exclusions', () => {
    const g = ruleCashAndCard(quote({ exclusions: ['Travel Insurance, meals, personal expenses, tips.', 'Any expenses of personal nature such as laundry.'] }));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'conditional-charge', rule: 'R1.8', sourceText: 'personal expenses' });
  });
  it('fires for forex or payment wording', () => {
    expect(ruleCashAndCard(quote({ surcharges: ['Forex charges are extra.'] }))[0]!.sourceText).toBe('Forex');
    expect(ruleCashAndCard(quote({ exclusions: ['Card payments carry a fee.'] }))[0]!.sourceText).toBe('payments');
  });
  it('does not fire when none of that wording is present', () => {
    expect(ruleCashAndCard(quote({ exclusions: ['Airfare.'], surcharges: ['Payable per hour of overtime.'] }))).toEqual([]);
  });
});

// ── R1.9 ──────────────────────────────────────────────────────────────────────

describe('R1.9 peak dates', () => {
  const volatile = ['The package price is subject to change without prior notice.'];
  it('fires when the price may change and no date fixes the season', () => {
    const g = rulePeakDates(quote({ surcharges: volatile }));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'price-volatility', rule: 'R1.9' });
    expect(g[0]!.sourceText).toMatch(/^subject to change without prior notice/);
    expect(g[0]!.reason).toMatch(/^This price may not hold for peak dates \(cherry blossom, autumn, New Year\)/);
  });
  it('does not fire when nothing says the price can change', () => {
    expect(rulePeakDates(quote({ surcharges: ['Overtime is charged per hour.'] }))).toEqual([]);
  });
  it.each(['Travel from 12 April to 19 April', 'Departure March 28', 'Valid for travel in 2026', 'Check-in 03/04/2026'])(
    'does not fire when the quote fixes the dates ("%s")',
    (when) => {
      expect(rulePeakDates(quote({ surcharges: volatile, itinerary: [{ day: 1, type: 'other', text: when }] }))).toEqual([]);
    },
  );
  it('"may" in "may change" is not a month', () => {
    expect(rulePeakDates(quote({ surcharges: ['Rates may change.'] }))).toHaveLength(1);
  });
  it('merges into an existing price-volatility ghost instead of adding a second one', () => {
    const ex = {
      ...quote({ surcharges: volatile }),
      candidateGhosts: [{ category: 'price-volatility' as const, sourceText: 'The package price is subject to change without prior notice.', sliceIndex: 0 }],
    } as unknown as Extraction;
    const ghosts = buildGhosts(ex).filter((g) => g.category === 'price-volatility');
    expect(ghosts).toHaveLength(1);
    expect(ghosts[0]!.reason).toContain('peak dates (cherry blossom, autumn, New Year)');
    expect(ghosts[0]!.rule).toBe('R1.9');
  });
  it('adds its own ghost when no price-volatility ghost exists', () => {
    const ex = { ...quote({ surcharges: volatile }), candidateGhosts: [] } as unknown as Extraction;
    expect(buildGhosts(ex).filter((g) => g.category === 'price-volatility')).toHaveLength(1);
  });
});

// ── R1.10 ─────────────────────────────────────────────────────────────────────

describe('R1.10 shopping stops', () => {
  it('fires on shopping-stop wording in a tour', () => {
    const g = ruleShoppingStops(quote({ itinerary: [{ day: 2, type: 'activity', text: 'Kyoto day tour with a pearl shop visit and a Souvenir stop' }] }));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'conditional-charge', rule: 'R1.10', sourceText: 'shop visit' });
  });
  it('does not fire on a place called a shopping street, or on free time to shop', () => {
    expect(ruleShoppingStops(quote({ itinerary: [{ day: 8, type: 'activity', text: 'Miyajima Omotesandō Shopping Street' }] }))).toEqual([]);
    expect(ruleShoppingStops(quote({ itinerary: [{ day: 6, type: 'other', text: 'Leisure day - relax, shop, or explore' }] }))).toEqual([]);
  });
});

// ── R1.11 ─────────────────────────────────────────────────────────────────────

describe('R1.11 disruption refunds', () => {
  const ferry: Item[] = [{ day: 8, type: 'activity', text: 'Miyajima - ferry tickets included' }];
  const clause = ['No refunds for unused services due to personal reasons.'];
  it('fires when unused services are not refunded and days depend on transport', () => {
    const g = ruleDisruptionRefund(quote({ cancellation: clause, itinerary: ferry }));
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ category: 'refund-risk', rule: 'R1.11', sourceText: clause[0] });
    expect(g[0]!.reason).toMatch(/^If trains are disrupted, missed activities are not refunded/);
    expect(g[0]!.reason).toContain('ferry');
  });
  it('does not fire without the clause', () => {
    expect(ruleDisruptionRefund(quote({ cancellation: ['Land part: 25% charge.'], itinerary: ferry }))).toEqual([]);
  });
  it('does not fire when no day depends on transport', () => {
    expect(ruleDisruptionRefund(quote({ cancellation: clause, itinerary: [{ day: 2, type: 'activity', text: 'Museum visit' }] }))).toEqual([]);
  });
});

// ── R1.12 de-duplication, idempotence, no invented prices ─────────────────────

const fixture = (n: string): Extraction => JSON.parse(readFileSync(`fixtures/${n}.json`, 'utf8')) as Extraction;
const QUOTES = ['quote-a', 'quote-b', 'quote-c'].map((n) => ({ n, ex: fixture(n) }));

const sig = (gs: Array<{ category: string; sourceText: string; rule?: string; question: string; reason: string }>): string[] =>
  gs.map((g) => `${g.rule ?? '-'}|${g.category}|${g.sourceText}|${g.question}|${g.reason}`);

describe('R1.12 de-duplication and idempotence', () => {
  it.each(QUOTES)('$n: applying all rules twice gives the same ghosts', ({ ex }) => {
    resetGhostCounter();
    const first = applyRules(ex);
    resetGhostCounter();
    const second = applyRules(ex);
    expect(sig(second)).toEqual(sig(first));
    expect(applyEdgeRules(ex).length).toBe(applyEdgeRules(ex).length);
  });

  it.each(QUOTES)('$n: the session is the same when built twice, ids included', ({ ex }) => {
    expect(newSession(ex).ghosts).toEqual(newSession(ex).ghosts);
  });

  it.each(QUOTES)('$n: no two ghosts share category and wording', ({ ex }) => {
    const seen = new Set<string>();
    for (const g of newSession(ex).ghosts) {
      const key = `${g.category}|${g.sourceText.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()}`;
      expect(seen.has(key), key).toBe(false);
      seen.add(key);
    }
  });

  it.each(QUOTES)('$n: feeding the session ghosts back in as candidates adds nothing (idempotent)', ({ ex }) => {
    const once = buildGhosts(ex);
    // Every source of every merged ghost goes back in as its own candidate.
    const again = buildGhosts({
      ...ex,
      candidateGhosts: once.flatMap((g) => g.sources.map((s) => ({ category: g.category, sourceText: s.text, sliceIndex: 0, reason: g.reason }))),
    });
    // A model candidate on the same wording as a rule ghost takes its place (it merges into its
    // category's group), so compare the wording the quote shows, not which ghost carries it.
    const wording = (gs: typeof once): string[] => [...new Set(gs.flatMap((g) => g.sources.map((s) => `${g.category}|${s.text}`)))].sort();
    expect(wording(again)).toEqual(wording(once));
  });

  it.each(QUOTES)('$n: edge rules add nothing for what G2, G6, G7 and G10 already cover', ({ ex }) => {
    const edge = applyEdgeRules(ex);
    const old = applyRules(ex).filter((g) => g.rule === undefined);
    for (const g of edge) {
      for (const o of old) {
        // The same category with the same wording would be the same ghost twice.
        if (g.category === o.category) expect(g.sourceText.toLowerCase()).not.toBe(o.sourceText.toLowerCase());
      }
    }
    // R1.4 never fires where a Shinkansen item already raises the missing ticket (G2); R1.7 never where a priced visa line raises G6.
    expect(edge.some((g) => g.rule === 'R1.4')).toBe(false);
    expect(edge.some((g) => g.rule === 'R1.7')).toBe(false);
    // R1.3 is about luggage, not the ticket: it must not repeat the G2 question.
    for (const g of edge.filter((x) => x.rule === 'R1.3')) expect(g.question).not.toMatch(/train ticket|ticket price/i);
  });

  it('every edge ghost has a rule id, a source wording, a reason and a question', () => {
    for (const { ex } of QUOTES) {
      for (const g of applyEdgeRules(ex)) {
        expect(g.rule).toMatch(/^R1\.\d+$/);
        expect(g.sourceText.trim().length).toBeGreaterThan(2);
        expect(g.reason.length).toBeGreaterThan(30);
        expect(g.question.endsWith('?')).toBe(true);
      }
    }
  });

  it('there is exactly one rule per R1.x id', () => {
    expect(EDGE_RULES.map((r) => r.id)).toEqual(['R1.1', 'R1.2', 'R1.3', 'R1.4', 'R1.5', 'R1.6', 'R1.7', 'R1.8', 'R1.9', 'R1.10', 'R1.11']);
  });
});

describe('no edge ghost states a price that is not in the quote', () => {
  // A number, or an amount with a currency mark, in a ghost must be a substring of the quote itself.
  const AMOUNT = /(?:[₹¥$€]\s?\d[\d,.]*|\bRs\.?\s?\d[\d,.]*|\bINR\s?\d[\d,.]*|\b\d[\d,]{3,}\b)/g;
  const check = (ex: ExtractionResultShape): void => {
    const body = JSON.stringify(ex);
    for (const g of applyEdgeRules(ex)) {
      for (const m of `${g.sourceText} ${g.reason} ${g.question}`.match(AMOUNT) ?? []) {
        expect(body.includes(m.trim()), `${g.rule}: "${m}"`).toBe(true);
      }
    }
  };
  it.each(QUOTES)('$n', ({ ex }) => check(ex));

  it('property: random quote wording never makes a rule invent an amount', () => {
    const words = fc.constantFrom(
      'Breakfast at Hotel', 'Tokyo DisneySea', 'Shinkansen pickup (Hotel → Station)', 'Travel Insurance, meals, personal expenses',
      'Visa', 'No refunds for unused services', 'Hakone ropeway', 'subject to change without notice', 'Hotel Rose Garden or Similar',
    );
    fc.assert(
      fc.property(fc.array(words, { minLength: 1, maxLength: 8 }), fc.constantFrom('meal', 'activity', 'transfer', 'hotel', 'other'), (lines, type) => {
        check(
          quote({
            inclusions: ['Visa', 'Hotels'],
            itinerary: lines.map((t, i) => ({ day: (i % 4) + 1, type, text: t })),
            exclusions: lines,
            surcharges: lines,
            cancellation: lines,
          }),
        );
      }),
      { numRuns: 80 },
    );
  });
});
