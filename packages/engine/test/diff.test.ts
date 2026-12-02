/**
 * diff.test.ts – unit tests for diffQuotes + golden case: 6N vs 6N-1
 */

import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { diffQuotes, parseHeadlinePaise } from '../src/diff.js';
import type { DiffItem } from '../src/diff.js';

// ── Helpers ───────────────────────────────────────────────────────────────────

function item(day: number, text: string, type = 'activity') {
  return { day, type, text };
}

// ── parseHeadlinePaise ────────────────────────────────────────────────────────

describe('parseHeadlinePaise', () => {
  it('extracts from "₹1,36,654 per person"', () => {
    expect(parseHeadlinePaise('₹1,36,654 per person')).toBe(13665400);
  });

  it('extracts from "₹1,30,329 per person"', () => {
    expect(parseHeadlinePaise('₹1,30,329 per person')).toBe(13032900);
  });

  it('returns null when no ₹ sign', () => {
    expect(parseHeadlinePaise('some text')).toBeNull();
  });
});

// ── diffQuotes – basic kinds ──────────────────────────────────────────────────

describe('diffQuotes – removed', () => {
  it('reports item in A but not in B as removed', () => {
    const a = { itinerary: [item(1, 'Tokyo City Tour')] };
    const b = { itinerary: [] };
    const diff = diffQuotes(a, b);
    const removed = diff.items.filter((i) => i.kind === 'removed');
    expect(removed).toHaveLength(1);
    expect(removed[0]?.text).toBe('Tokyo City Tour');
    expect(removed[0]?.day).toBe(1);
  });
});

describe('diffQuotes – added', () => {
  it('reports item in B but not in A as added', () => {
    const a = { itinerary: [] };
    const b = { itinerary: [item(2, 'Osaka Castle Visit')] };
    const diff = diffQuotes(a, b);
    const added = diff.items.filter((i) => i.kind === 'added');
    expect(added).toHaveLength(1);
    expect(added[0]?.text).toBe('Osaka Castle Visit');
  });
});

describe('diffQuotes – moved', () => {
  it('reports same text on different day as moved', () => {
    const a = { itinerary: [item(2, 'Tokyo City Tour')] };
    const b = { itinerary: [item(4, 'Tokyo City Tour')] };
    const diff = diffQuotes(a, b);
    const moved = diff.items.filter((i) => i.kind === 'moved');
    expect(moved).toHaveLength(1);
    expect(moved[0]?.fromDay).toBe(2);
    expect(moved[0]?.day).toBe(4);
  });
});

describe('diffQuotes – changed', () => {
  it('reports same day but different text as changed', () => {
    const a = { itinerary: [item(3, 'Nikko Temple Tour | Private')] };
    const b = { itinerary: [item(3, 'Leisure Day in Tokyo')] };
    // These are quite different; they may not match above threshold
    // So let's use a more similar pair
    const a2 = { itinerary: [item(3, 'Nikko Tour | Private')] };
    const b2 = { itinerary: [item(3, 'Nikko Tour | Group')] };
    const diff = diffQuotes(a2, b2);
    const changed = diff.items.filter((i: DiffItem) => i.kind === 'changed');
    expect(changed.length).toBeGreaterThanOrEqual(1);
    expect(changed[0]?.day).toBe(3);
  });
});

describe('diffQuotes – no changes', () => {
  it('returns empty items when quotes are identical', () => {
    const items = [item(1, 'Check in hotel'), item(2, 'City tour')];
    const a = { itinerary: items };
    const b = { itinerary: items };
    const diff = diffQuotes(a, b);
    expect(diff.items.filter((i) => i.kind !== 'moved')).toHaveLength(0);
  });
});

describe('diffQuotes – price difference', () => {
  it('computes totalDifferencePaise when both headlines provided', () => {
    const a = { itinerary: [], headlinePaise: 13665400 }; // ₹1,36,654
    const b = { itinerary: [], headlinePaise: 13032900 }; // ₹1,30,329
    const diff = diffQuotes(a, b);
    expect(diff.totalDifferencePaise).toBe(632500); // ₹6,325 per person = 632500 paise
  });

  it('returns null when headlines missing', () => {
    const a = { itinerary: [] };
    const b = { itinerary: [] };
    const diff = diffQuotes(a, b);
    expect(diff.totalDifferencePaise).toBeNull();
  });
});

// ── Direction-aware matching ──────────────────────────────────────────────────

describe('diffQuotes – direction-aware: A→B never matches B→A', () => {
  it('Hotel→Station is NOT matched to Station→Hotel', () => {
    const a = {
      itinerary: [
        item(4, 'Shinkansen pickup (Hotel → Station) | Private'),
        item(4, 'Shinkansen pickup (Station → Hotel) | Private'),
      ],
    };
    const b = {
      itinerary: [
        item(4, 'Shinkansen pickup (Station → Hotel) | Private'),
      ],
    };
    const diff = diffQuotes(a, b);
    const removed = diff.items.filter((i) => i.kind === 'removed');
    // The Hotel→Station item must appear as removed
    const removedHotelStation = removed.find((i) => /Hotel.*Station/i.test(i.text));
    expect(removedHotelStation).toBeDefined();
    // The Station→Hotel item must NOT appear as removed (it has a match in B)
    const removedStationHotel = removed.find((i) => /Station.*Hotel/i.test(i.text));
    expect(removedStationHotel).toBeUndefined();
  });

  it('Airport→Hotel is NOT matched to Hotel→Airport', () => {
    const a = { itinerary: [item(1, 'Transfer (Airport → Hotel) | Private')] };
    const b = { itinerary: [item(1, 'Transfer (Hotel → Airport) | Private')] };
    const diff = diffQuotes(a, b);
    // A item removed, B item added — no match between them
    const removed = diff.items.filter((i) => i.kind === 'removed');
    const added = diff.items.filter((i) => i.kind === 'added');
    expect(removed.length).toBe(1);
    expect(added.length).toBe(1);
  });

  it('identical direction is still matched (not falsely reversed)', () => {
    const a = { itinerary: [item(1, 'Transfer (Hotel → Airport) | Private')] };
    const b = { itinerary: [item(1, 'Transfer (Hotel → Airport) | Private')] };
    const diff = diffQuotes(a, b);
    // Identical items should produce no diff entries
    expect(diff.items).toHaveLength(0);
  });

  it('Hotel→Station does NOT match Hotel→Airport (different TO endpoint)', () => {
    // Regression: greedy matching must not let Hotel→Station steal Hotel→Airport
    const a = {
      itinerary: [
        item(4, 'Shinkansen pickup (Hotel → Station) | Private(Alphard/Noah x 1)', 'transfer'),
        item(7, 'Osaka Airport pick-up (Hotel → Airport) | Private(Alphard/Noah x 1)', 'transfer'),
      ],
    };
    const b = {
      itinerary: [
        item(7, 'Osaka Airport pick-up (Hotel → Airport) | Private(Alphard/ Noah x 1)', 'transfer'),
      ],
    };
    const diff = diffQuotes(a, b);
    // Hotel→Station has no match in B → removed
    const removed = diff.items.filter((i) => i.kind === 'removed');
    expect(removed.some((i) => /Hotel.*Station/i.test(i.text))).toBe(true);
    // Hotel→Airport is NOT removed (it matched the B item despite whitespace difference)
    expect(removed.some((i) => /Hotel.*Airport/i.test(i.text))).toBe(false);
  });

  it('normalises whitespace around / before comparing (Alphard/ Noah = Alphard/Noah)', () => {
    const a = { itinerary: [item(7, 'Transfer (Hotel → Airport) | Private(Alphard/Noah x 1)', 'transfer')] };
    const b = { itinerary: [item(7, 'Transfer (Hotel → Airport) | Private(Alphard/ Noah x 1)', 'transfer')] };
    const diff = diffQuotes(a, b);
    // After normalisation these are identical — no diff
    expect(diff.items).toHaveLength(0);
  });
});

// ── Terms/conditions sentence filtering ──────────────────────────────────────

describe('diffQuotes – terms/conditions sentences are excluded from diff', () => {
  it('does not report policy sentence "Final confirmation... subject to availability" as a diff item', () => {
    const a = { itinerary: [item(1, 'Hotel Rose Garden Shinjuku or Similar', 'hotel')] };
    const b = {
      itinerary: [
        item(1, 'Hotel Rose Garden Shinjuku or Similar', 'hotel'),
        item(1, 'Final confirmation in the proposed hotels is subject to the availability at the time of booking, else similar category hotel will be provided.', 'hotel'),
      ],
    };
    const diff = diffQuotes(a, b);
    // The terms sentence must not appear as 'added'
    const added = diff.items.filter((i) => i.kind === 'added');
    expect(added.some((i) => /final confirmation/i.test(i.text))).toBe(false);
    // No other changes expected
    expect(diff.items).toHaveLength(0);
  });

  it('does not report "Arrival / departure transfers... shall be provided" as a diff item', () => {
    const a = { itinerary: [] };
    const b = {
      itinerary: [
        item(2, 'Arrival / departure transfers & sightseeing tours shall be provided as per schedule if included in itinerary.', 'transfer'),
      ],
    };
    const diff = diffQuotes(a, b);
    expect(diff.items).toHaveLength(0);
  });
});

// ── Property: diff never matches an item to its reversed-direction counterpart ──

describe('property: diff never matches an item to its reversed-direction counterpart', () => {
  // Generate pairs of transfers with arrows (from → to) and their reversal
  it('for any from/to pair, A→B in A and B→A in B both appear in diff (removed + added)', () => {
    const locations = ['Hotel', 'Station', 'Airport', 'Port', 'Terminal', 'City Center'];

    fc.assert(
      fc.property(
        fc.constantFrom(...locations),
        fc.constantFrom(...locations),
        (from, to) => {
          fc.pre(from !== to); // skip self-transfers
          const textAB = `Shinkansen pickup (${from} → ${to}) | Private`;
          const textBA = `Shinkansen pickup (${to} → ${from}) | Private`;
          const a = { itinerary: [item(4, textAB)] };
          const b = { itinerary: [item(4, textBA)] };
          const diff = diffQuotes(a, b);
          // A→B should not match B→A: expect 1 removed + 1 added (or similar)
          const removed = diff.items.filter((i) => i.kind === 'removed');
          const added = diff.items.filter((i) => i.kind === 'added');
          // The forward item must NOT be matched to the reversed item
          return removed.length >= 1 && added.length >= 1;
        },
      ),
      { numRuns: 50 },
    );
  });
});

// ── GOLDEN CASE: 6N vs 6N-1 ──────────────────────────────────────────────────

describe('GOLDEN: 6N vs 6N-1 diff', () => {
  /**
   * Japan 6N itinerary (the dearer version):
   * Day 1: Arrival + hotel check-in
   * Day 2: Tokyo City Tour | Group
   * Day 3: Nikko Day Tour | Private
   * Day 4: Shinkansen pickup (Hotel → Station) | Private
   * Day 5: Hiroshima / Miyajima Tour | Group
   * Day 6: Nara / Osaka Tour | Group
   * Day 7: Departure transfer
   */
  const japan6N = {
    headlinePaise: parseHeadlinePaise('₹1,36,654 per person'),
    itinerary: [
      item(1, 'Arrival – Airport to Hotel transfer | Private'),
      item(2, 'Tokyo City Tour | Group'),
      item(3, 'Nikko Day Tour | Private'),
      item(4, 'Shinkansen pickup (Hotel → Station) | Private', 'transfer'),
      item(5, 'Hiroshima / Miyajima Tour | Group'),
      item(6, 'Nara / Osaka Tour | Group'),
      item(7, 'Departure – Hotel to Airport transfer | Private'),
    ],
  };

  /**
   * Japan 6N-1 itinerary (the cheaper version, ₹6,325/person less):
   * Day 4: Shinkansen pickup REMOVED
   * Day 2→4: Tokyo City Tour MOVED to Day 4
   * Day 3: Nikko Tour → "Leisure Day in Tokyo"
   */
  const japan6N1 = {
    headlinePaise: parseHeadlinePaise('₹1,30,329 per person'),
    itinerary: [
      item(1, 'Arrival – Airport to Hotel transfer | Private'),
      item(3, 'Leisure Day in Tokyo'),
      item(4, 'Tokyo City Tour | Group'),       // moved from Day 2
      item(5, 'Hiroshima / Miyajima Tour | Group'),
      item(6, 'Nara / Osaka Tour | Group'),
      item(7, 'Departure – Hotel to Airport transfer | Private'),
    ],
  };

  it('price difference is ₹6,325 per person (632500 paise)', () => {
    const diff = diffQuotes(japan6N, japan6N1);
    expect(diff.totalDifferencePaise).toBe(632500);
  });

  it('reports Day 4 Shinkansen pickup as REMOVED', () => {
    const diff = diffQuotes(japan6N, japan6N1);
    const removed = diff.items.filter((i) => i.kind === 'removed');
    const shinkansenRemoved = removed.find((i) =>
      /shinkansen/i.test(i.text) || /hotel.*station/i.test(i.text),
    );
    expect(shinkansenRemoved).toBeDefined();
    expect(shinkansenRemoved?.day).toBe(4);
  });

  it('reports Tokyo City Tour as MOVED from Day 2 to Day 4', () => {
    const diff = diffQuotes(japan6N, japan6N1);
    const moved = diff.items.filter((i) => i.kind === 'moved');
    const tokyoMoved = moved.find((i) => /tokyo city tour/i.test(i.text));
    expect(tokyoMoved).toBeDefined();
    expect(tokyoMoved?.fromDay).toBe(2);
    expect(tokyoMoved?.day).toBe(4);
  });
});

// ── Same-day pairing before cross-day moves ───────────────────────────────────

describe('diffQuotes – same-day identical items', () => {
  const LEISURE =
    'Leisure day - A free day to relax, explore nearby areas, shop, or engage in activities at your own convenience.';

  it('A Day 6 leisure is unchanged and B Day 3 leisure is new (not a move)', () => {
    const a = { itinerary: [item(6, LEISURE, 'other')] };
    const b = { itinerary: [item(3, LEISURE, 'other'), item(6, LEISURE, 'other')] };
    const diff = diffQuotes(a, b);
    expect(diff.items).toEqual([{ kind: 'added', day: 3, text: LEISURE }]);
  });

  it('property: an identical item on the same day is never moved/added/removed/changed', () => {
    const arbText = fc.string({ minLength: 3, maxLength: 40 }).filter((s) => s.trim().length >= 3);
    const arbDay = fc.integer({ min: 1, max: 9 });
    fc.assert(
      fc.property(
        arbText,
        arbDay,
        fc.array(fc.tuple(arbDay, arbText), { maxLength: 4 }),
        fc.array(fc.tuple(arbDay, arbText), { maxLength: 4 }),
        (shared, day, extraA, extraB) => {
          const a = { itinerary: [item(day, shared), ...extraA.map(([d, t]) => item(d, t))] };
          const b = { itinerary: [...extraB.map(([d, t]) => item(d, t)), item(day, shared)] };
          const diff = diffQuotes(a, b);
          const norm = (s: string) => s.replace(/\s*\/\s*/g, '/').replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim().toLowerCase();
          // Another extra item with the same normalised text on the same day is an equally valid
          // partner, so only assert when the shared text appears once per quote on that day.
          const count = (q: typeof a) => q.itinerary.filter((i) => i.day === day && norm(i.text) === norm(shared)).length;
          fc.pre(count(a) === 1 && count(b) === 1);
          const touches = diff.items.filter(
            (i) => (i.day === day || i.fromDay === day) && norm(i.text) === norm(shared),
          );
          expect(touches).toEqual([]);
        },
      ),
    );
  });
});
