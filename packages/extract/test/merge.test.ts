/**
 * merge.test.ts – unit tests for mergeSliceResults
 */

import { describe, it, expect } from 'vitest';
import { mergeSliceResults } from '../src/merge.js';
import type { RawSliceResult } from '../src/types.js';

function makeSlice(overrides: Partial<RawSliceResult> = {}): RawSliceResult {
  return {
    header: {
      travellers: '2 Adults',
      roomType: '1 Double Bed',
      duration: '6 Nights / 7 Days',
      inclusions: ['Hotels', 'Sightseeings', 'Transfers', 'Visa'],
      headline: '₹1,36,654 per person',
    },
    pricedLines: [],
    itinerary: [],
    terms: {
      exclusions: [],
      cancellation: [],
      surcharges: [],
      standardCheckInTime: null,
      standardCheckOutTime: null,
    },
    marketingClaims: [],
    candidateGhosts: [],
    ...overrides,
  };
}

describe('mergeSliceResults – basic', () => {
  it('throws when given zero slices', () => {
    expect(() => mergeSliceResults([])).toThrow();
  });

  it('single slice → merged: false', () => {
    const result = mergeSliceResults([makeSlice()]);
    expect(result.merged).toBe(false);
  });

  it('two slices → merged: true', () => {
    const result = mergeSliceResults([makeSlice(), makeSlice()]);
    expect(result.merged).toBe(true);
  });

  it('uses header from first slice with non-empty headline', () => {
    const a = makeSlice({ header: { travellers: '2 Adults', roomType: '1 Double Bed', duration: '6N', inclusions: [], headline: '' } });
    const b = makeSlice({ header: { travellers: '2 Adults', roomType: '1 Double Bed', duration: '6N', inclusions: [], headline: '₹1,36,654 per person' } });
    const result = mergeSliceResults([a, b]);
    expect(result.header.headline).toBe('₹1,36,654 per person');
  });
});

describe('mergeSliceResults – headline currency', () => {
  const hdr = (headline: string) => ({
    travellers: '2 Adults', roomType: '1 Double Bed', duration: '6N', inclusions: [], headline,
  });

  it('a later tile with a yen headline does not replace the INR headline', () => {
    const a = makeSlice({ header: hdr('₹1,30,329 / person') });
    const b = makeSlice({ header: hdr('¥150,000') });
    expect(mergeSliceResults([a, b]).header.headline).toBe('₹1,30,329 / person');
  });

  it('an earlier yen headline is skipped in favour of a later INR one', () => {
    const a = makeSlice({ header: hdr('¥150,000') });
    const b = makeSlice({ header: hdr('Rs. 1,30,329 per person') });
    expect(mergeSliceResults([a, b]).header.headline).toBe('Rs. 1,30,329 per person');
  });

  it('a quote with only a yen price has an unknown (empty) headline', () => {
    const r = mergeSliceResults([makeSlice({ header: hdr('¥150,000') }), makeSlice({ header: hdr('$900') })]);
    expect(r.header.headline).toBe('');
  });

  it('mixed-currency or digit-less text is not accepted', () => {
    expect(mergeSliceResults([makeSlice({ header: hdr('₹1,30,329 (¥150,000)') })]).header.headline).toBe('');
    expect(mergeSliceResults([makeSlice({ header: hdr('₹ per person') })]).header.headline).toBe('');
  });

  it('header facts missing on the headline tile are filled from other tiles', () => {
    const a = makeSlice({ header: { travellers: '', roomType: '', duration: '', inclusions: [], headline: '₹1,30,329 / person' } });
    const b = makeSlice({ header: hdr('') });
    const r = mergeSliceResults([a, b]).header;
    expect(r.headline).toBe('₹1,30,329 / person');
    expect(r.travellers).toBe('2 Adults');
  });

  it('foreign amounts in priced lines are kept as written', () => {
    const line = { label: 'Overtime per hour', amountAsWritten: '¥15,000', sliceIndex: 1 };
    const r = mergeSliceResults([makeSlice(), makeSlice({ pricedLines: [line] })]);
    expect(r.pricedLines[0]?.amountAsWritten).toBe('¥15,000');
  });
});

describe('mergeSliceResults – priced lines de-duplication', () => {
  it('identical priced lines appear once', () => {
    const line = { label: 'Visa Cost', amountAsWritten: '₹5,000', sliceIndex: 0 };
    const a = makeSlice({ pricedLines: [line] });
    const b = makeSlice({ pricedLines: [{ ...line, sliceIndex: 1 }] });
    const result = mergeSliceResults([a, b]);
    expect(result.pricedLines).toHaveLength(1);
    expect(result.pricedLines[0]?.label).toBe('Visa Cost');
  });

  it('two different priced lines both appear', () => {
    const a = makeSlice({ pricedLines: [{ label: 'Visa Cost', amountAsWritten: '₹5,000', sliceIndex: 0 }] });
    const b = makeSlice({ pricedLines: [{ label: 'Land Package', amountAsWritten: '₹1,10,000', sliceIndex: 1 }] });
    const result = mergeSliceResults([a, b]);
    expect(result.pricedLines).toHaveLength(2);
  });

  it('amount disagreement on same label raises contradiction ghost', () => {
    const a = makeSlice({ pricedLines: [{ label: 'Visa Cost', amountAsWritten: '₹5,000', sliceIndex: 0 }] });
    const b = makeSlice({ pricedLines: [{ label: 'Visa Cost', amountAsWritten: '₹7,500', sliceIndex: 1 }] });
    const result = mergeSliceResults([a, b]);
    const contradictions = result.candidateGhosts.filter((g) => g.category === 'contradiction');
    expect(contradictions.length).toBeGreaterThan(0);
  });
});

describe('mergeSliceResults – itinerary de-duplication', () => {
  it('same day+type+text appears once', () => {
    const item = { day: 1, type: 'hotel' as const, text: 'Check in at hotel', sliceIndex: 0 };
    const a = makeSlice({ itinerary: [item] });
    const b = makeSlice({ itinerary: [{ ...item, sliceIndex: 1 }] });
    const result = mergeSliceResults([a, b]);
    expect(result.itinerary).toHaveLength(1);
  });

  it('different days produce separate items', () => {
    const a = makeSlice({ itinerary: [{ day: 1, type: 'hotel' as const, text: 'Check in', sliceIndex: 0 }] });
    const b = makeSlice({ itinerary: [{ day: 2, type: 'hotel' as const, text: 'Check in', sliceIndex: 1 }] });
    const result = mergeSliceResults([a, b]);
    expect(result.itinerary).toHaveLength(2);
  });
});

describe('mergeSliceResults – ghost de-duplication', () => {
  it('same category + similar sourceText appears once', () => {
    const ghost = { category: 'occupancy' as const, sourceText: 'Travelers: 2 Adults', sliceIndex: 0 };
    const a = makeSlice({ candidateGhosts: [ghost] });
    const b = makeSlice({ candidateGhosts: [{ ...ghost, sliceIndex: 1 }] });
    const result = mergeSliceResults([a, b]);
    const occupancyGhosts = result.candidateGhosts.filter((g) => g.category === 'occupancy');
    expect(occupancyGhosts.length).toBe(1);
  });

  it('different categories both appear even with same text', () => {
    const a = makeSlice({ candidateGhosts: [{ category: 'occupancy' as const, sourceText: 'Travelers: 2 Adults', sliceIndex: 0 }] });
    const b = makeSlice({ candidateGhosts: [{ category: 'missing-leg' as const, sourceText: 'Travelers: 2 Adults', sliceIndex: 0 }] });
    const result = mergeSliceResults([a, b]);
    expect(result.candidateGhosts.length).toBeGreaterThanOrEqual(2);
  });
});

describe('mergeSliceResults – marketingClaims de-duplication', () => {
  it('marketing claims from multiple slices are merged and de-duplicated', () => {
    const a = makeSlice({ marketingClaims: ['Transparent Pricing: No hidden costs'] });
    const b = makeSlice({ marketingClaims: ['Transparent Pricing: No hidden costs', 'Best value guaranteed'] });
    const result = mergeSliceResults([a, b]);
    expect(result.marketingClaims).toHaveLength(2);
    expect(result.marketingClaims).toContain('Transparent Pricing: No hidden costs');
    expect(result.marketingClaims).toContain('Best value guaranteed');
  });

  it('no marketing claims → empty array', () => {
    const result = mergeSliceResults([makeSlice()]);
    expect(result.marketingClaims).toEqual([]);
  });
});

describe('mergeSliceResults – standardCheckOutTime', () => {
  it('picks first non-empty check-out time', () => {
    const a = makeSlice({ terms: { exclusions: [], cancellation: [], surcharges: [], standardCheckInTime: '3 PM', standardCheckOutTime: '10 AM' } });
    const b = makeSlice({ terms: { exclusions: [], cancellation: [], surcharges: [], standardCheckInTime: null, standardCheckOutTime: null } });
    const result = mergeSliceResults([a, b]);
    expect(result.terms.standardCheckOutTime).toBe('10 AM');
    expect(result.terms.standardCheckInTime).toBe('3 PM');
  });

  it('null when no slice has a check-out time', () => {
    const result = mergeSliceResults([makeSlice()]);
    expect(result.terms.standardCheckOutTime).toBeNull();
  });
});

describe('dayTitles', () => {
  it('keeps the first heading seen for each day across slices', () => {
    const a = makeSlice({ dayTitles: [{ day: 8, title: 'Osaka City Tour', sliceIndex: 0 }] });
    const b = makeSlice({ dayTitles: [{ day: 8, title: 'Osaka City Tour (copy)', sliceIndex: 1 }, { day: 9, title: 'Departure', sliceIndex: 1 }] });
    const out = mergeSliceResults([a, b]);
    expect(out.dayTitles).toEqual([
      { day: 8, title: 'Osaka City Tour', sliceIndex: 0 },
      { day: 9, title: 'Departure', sliceIndex: 1 },
    ]);
  });
});
