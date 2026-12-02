/**
 * rules.test.ts – unit + property tests for deterministic ghost rules
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import {
  ruleOccupancy,
  ruleFlights,
  ruleNoHiddenCosts,
  ruleVisa,
  ruleTaxTreatment,
  ruleCityMismatch,
  cityFromTitle,
  applyRules,
} from '../src/rules.js';
import { resetGhostCounter } from '../src/ghost.js';
import type { ExtractionResultShape } from '../src/rules.js';

beforeEach(() => resetGhostCounter());

function base(overrides: Partial<ExtractionResultShape> = {}): ExtractionResultShape {
  return {
    header: {
      travellers: '1 Adult',
      roomType: 'Single Room',
      inclusions: ['Hotels', 'Sightseeings', 'Transfers', 'Visa'],
      headline: '₹1,36,654 per person',
      ...overrides.header,
    },
    pricedLines: overrides.pricedLines ?? [],
    terms: {
      exclusions: [],
      surcharges: [],
      ...overrides.terms,
    },
    ...(overrides.itinerary ? { itinerary: overrides.itinerary } : {}),
    ...(overrides.dayTitles ? { dayTitles: overrides.dayTitles } : {}),
  };
}

// ── R-OCCUPANCY ───────────────────────────────────────────────────────────────

describe('ruleOccupancy', () => {
  it('fires when travellers = 2 Adults', () => {
    const result = ruleOccupancy(base({ header: { travellers: '2 Adults', roomType: 'Single Room', inclusions: [], headline: '₹1,36,654 per person' } }));
    expect(result.length).toBe(1);
    expect(result[0]?.category).toBe('occupancy');
  });

  it('fires when room type is twin sharing', () => {
    const result = ruleOccupancy(base({ header: { travellers: '1 Adult', roomType: 'Twin Sharing', inclusions: [], headline: '₹1,36,654 per person' } }));
    expect(result.length).toBe(1);
  });

  it('fires when room type is Double Bed', () => {
    const result = ruleOccupancy(base({ header: { travellers: '1 Adult', roomType: '1 Double Bed', inclusions: [], headline: '₹1,36,654 per person' } }));
    expect(result.length).toBe(1);
  });

  it('does NOT fire for solo traveller in single room', () => {
    const result = ruleOccupancy(base());
    expect(result.length).toBe(0);
  });
});

// ── R-FLIGHTS ─────────────────────────────────────────────────────────────────

describe('ruleFlights', () => {
  it('fires when flights not in inclusions and no priced flight line', () => {
    const result = ruleFlights(base({
      terms: { exclusions: ['Airfare unless mentioned in the inclusion'], surcharges: [] },
    }));
    expect(result.length).toBe(1);
    expect(result[0]?.category).toBe('excluded');
  });

  it('does NOT fire when flights are in inclusions', () => {
    const result = ruleFlights(base({
      header: { travellers: '1 Adult', roomType: 'Single', inclusions: ['Hotels', 'Flights'], headline: '₹1,36,654' },
    }));
    expect(result.length).toBe(0);
  });

  it('does NOT fire when airfare is a priced line', () => {
    const result = ruleFlights(base({
      pricedLines: [{ label: 'Airfare (Return)', amountAsWritten: '₹45,000' }],
    }));
    expect(result.length).toBe(0);
  });

  it('sourceText references the exclusion clause when present', () => {
    const exclusionText = 'Airfare unless mentioned in the inclusion';
    const result = ruleFlights(base({
      terms: { exclusions: [exclusionText], surcharges: [] },
    }));
    expect(result[0]?.sourceText).toContain('Airfare');
  });
});

// ── R-NOSHOW ──────────────────────────────────────────────────────────────────

describe('ruleNoHiddenCosts', () => {
  it('fires when headline says "No hidden costs" and exclusions exist', () => {
    const result = ruleNoHiddenCosts({
      ...base(),
      header: { travellers: '2 Adults', roomType: 'Double', inclusions: [], headline: 'Transparent Pricing: No hidden costs' },
      terms: { exclusions: ['Airfare', 'Visa on arrival'], surcharges: [] },
    });
    expect(result.length).toBe(1);
    expect(result[0]?.category).toBe('contradiction');
  });

  it('does NOT fire when exclusions list is empty', () => {
    const result = ruleNoHiddenCosts({
      ...base(),
      header: { travellers: '1 Adult', roomType: 'Single', inclusions: [], headline: 'Transparent Pricing: No hidden costs' },
      terms: { exclusions: [], surcharges: [] },
    });
    expect(result.length).toBe(0);
  });

  it('does NOT fire when there is no marketing claim', () => {
    const result = ruleNoHiddenCosts(base({
      terms: { exclusions: ['Airfare'], surcharges: [] },
    }));
    expect(result.length).toBe(0);
  });

  // Property: R-NOSHOW never fires when exclusions list is empty
  it('property: never fires when exclusions list is empty', () => {
    fc.assert(
      fc.property(fc.string(), (headline) => {
        resetGhostCounter();
        const result = ruleNoHiddenCosts({
          header: { travellers: '1 Adult', roomType: 'Single', inclusions: [], headline },
          pricedLines: [],
          terms: { exclusions: [], surcharges: [] },
        });
        return result.length === 0;
      }),
      { numRuns: 200 },
    );
  });
});

// ── R-VISA ────────────────────────────────────────────────────────────────────

describe('ruleVisa', () => {
  it('fires when visa line has single total without breakdown', () => {
    const result = ruleVisa(base({
      pricedLines: [{ label: 'Visa Cost', amountAsWritten: '2 Adults ₹5,000' }],
    }));
    expect(result.length).toBe(1);
    expect(result[0]?.category).toBe('tax-treatment');
  });

  it('does NOT fire when no visa line', () => {
    const result = ruleVisa(base({
      pricedLines: [{ label: 'Land Package', amountAsWritten: '₹1,10,000' }],
    }));
    expect(result.length).toBe(0);
  });

  it('does NOT fire when visa has breakdown keywords', () => {
    const result = ruleVisa(base({
      pricedLines: [{ label: 'Visa Cost', amountAsWritten: 'Consulate ₹2,500 + VFS ₹1,000 + Service ₹1,500' }],
    }));
    expect(result.length).toBe(0);
  });
});

// ── R-TAX ─────────────────────────────────────────────────────────────────────

describe('ruleTaxTreatment', () => {
  it('fires when headline × 2 ≠ sum of priced lines', () => {
    // Headline: ₹1,36,654/person × 2 adults = ₹2,73,308
    // But priced lines sum to ₹2,00,000 — mismatch
    const result = ruleTaxTreatment({
      header: { travellers: '2 Adults', roomType: 'Double', inclusions: [], headline: '₹1,36,654 per person' },
      pricedLines: [
        { label: 'Land Package', amountAsWritten: '₹1,70,000' },
        { label: 'Visa', amountAsWritten: '₹5,000' },
      ],
      terms: { exclusions: [], surcharges: [] },
    });
    expect(result.length).toBe(1);
    expect(result[0]?.category).toBe('tax-treatment');
  });

  it('does NOT fire when no priced lines', () => {
    const result = ruleTaxTreatment(base());
    expect(result.length).toBe(0);
  });

  it('does NOT fire when amounts match within ₹1 tolerance', () => {
    // headline 1 adult × 1 = ₹5,000; priced lines = ₹5,000
    const result = ruleTaxTreatment({
      header: { travellers: '1 Adult', roomType: 'Single', inclusions: [], headline: '₹5,000 per person' },
      pricedLines: [{ label: 'Land', amountAsWritten: '₹5,000' }],
      terms: { exclusions: [], surcharges: [] },
    });
    expect(result.length).toBe(0);
  });
});

// ── applyRules ────────────────────────────────────────────────────────────────

describe('applyRules (combined)', () => {
  it('runs all five rules and aggregates results', () => {
    const input: ExtractionResultShape = {
      header: {
        travellers: '2 Adults',
        roomType: '1 Double Bed',
        inclusions: ['Hotels', 'Sightseeings', 'Transfers', 'Visa'],
        headline: 'Transparent Pricing: No hidden costs — ₹1,36,654 per person',
      },
      pricedLines: [
        { label: 'Visa Cost', amountAsWritten: '2 Adults ₹5,000' },
      ],
      terms: {
        exclusions: ['Airfare unless mentioned in the inclusion', 'Meals'],
        surcharges: ['Night surcharge 22:00–07:29'],
      },
    };
    const ghosts = applyRules(input);
    const categories = ghosts.map((g) => g.category);
    expect(categories).toContain('occupancy');    // R-OCCUPANCY (2 Adults + Double Bed)
    expect(categories).toContain('excluded');      // R-FLIGHTS
    expect(categories).toContain('contradiction'); // R-NOSHOW
    expect(categories).toContain('tax-treatment'); // R-VISA
  });
});

// ── R-CITY-MISMATCH ───────────────────────────────────────────────────────────

describe('ruleCityMismatch', () => {
  const day8 = (title: string, text: string): ExtractionResultShape =>
    base({
      dayTitles: [{ day: 8, title }],
      itinerary: [{ day: 8, type: 'activity', text }],
    });

  it('fires for "Osaka City Tour" with pick up and drop at Hiroshima station', () => {
    const out = ruleCityMismatch(
      day8('Osaka City Tour', 'Hiroshima day tour - Pick up and drop at Hiroshima station Hiroshima Peace Memorial Park'),
    );
    expect(out).toHaveLength(1);
    expect(out[0]?.category).toBe('missing-leg');
    expect(out[0]?.sourceText).toBe('Pick up and drop at Hiroshima station');
    expect(out[0]?.question).toMatch(/Osaka and Hiroshima/);
  });

  it('does not fire when the cities match, in any letter case', () => {
    expect(ruleCityMismatch(day8('Osaka City Tour', 'Pick up and drop at osaka station'))).toHaveLength(0);
  });

  it('does not fire without a day title or without a pickup phrase', () => {
    expect(ruleCityMismatch(base({ itinerary: [{ day: 8, type: 'activity', text: 'Pick up and drop at Hiroshima station' }] }))).toHaveLength(0);
    expect(ruleCityMismatch(day8('Osaka City Tour', 'Dotonbori walk'))).toHaveLength(0);
  });

  it('ignores titles that do not name a city tour', () => {
    expect(cityFromTitle('Departure from Osaka')).toBeNull();
    expect(cityFromTitle('Osaka City Tour')).toBe('Osaka');
    expect(cityFromTitle('Kyoto- Nara Day Trip')).toBe('Kyoto- Nara');
  });

  it('is included in applyRules', () => {
    const out = applyRules(day8('Osaka City Tour', 'Pick up and drop at Hiroshima station'));
    expect(out.some((g) => g.category === 'missing-leg')).toBe(true);
  });
});
