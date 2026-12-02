/**
 * schema.test.ts – validation happy/sad paths for ExtractionResult schema
 */

import { describe, it, expect } from 'vitest';
import { validateExtraction } from '../src/schema.js';

const VALID_SLICE = {
  header: {
    travellers: '2 Adults',
    roomType: '1 Double Bed',
    duration: '6 Nights / 7 Days',
    inclusions: ['Hotels', 'Sightseeings', 'Transfers', 'Visa'],
    headline: '₹1,36,654 per person',
  },
  pricedLines: [
    { label: 'Visa Cost', amountAsWritten: '2 Adults ₹5,000', sliceIndex: 0 },
  ],
  itinerary: [
    { day: 1, type: 'hotel', text: 'Check in at hotel in Tokyo', sliceIndex: 0 },
    { day: 2, type: 'transfer', text: 'Shinkansen pickup (Hotel → Station)', sliceIndex: 0 },
  ],
  terms: {
    exclusions: ['Airfare unless mentioned in the inclusion'],
    cancellation: ['25% cancel charges before 20 days'],
    surcharges: ['Night pickup surcharge between 22:00 – 07:29'],
  },
  candidateGhosts: [
    {
      category: 'occupancy',
      sourceText: 'Travelers: 2 Adults',
      sliceIndex: 0,
      reason: 'Priced for 2 adults.',
    },
  ],
};

describe('validateExtraction – happy path', () => {
  it('accepts a valid slice result', () => {
    const result = validateExtraction(VALID_SLICE);
    expect(result.header.travellers).toBe('2 Adults');
    expect(result.pricedLines).toHaveLength(1);
    expect(result.itinerary).toHaveLength(2);
    expect(result.candidateGhosts[0]?.category).toBe('occupancy');
  });

  it('accepts empty arrays for optional lists', () => {
    const slim = {
      ...VALID_SLICE,
      pricedLines: [],
      itinerary: [],
      terms: { exclusions: [], cancellation: [], surcharges: [] },
      candidateGhosts: [],
    };
    expect(() => validateExtraction(slim)).not.toThrow();
  });
});

describe('validateExtraction – sad paths', () => {
  it('throws when header is missing', () => {
    const { header: _h, ...noHeader } = VALID_SLICE;
    expect(() => validateExtraction(noHeader)).toThrow();
  });

  it('accepts a tile without header facts (empty strings mean "not on this tile")', () => {
    const tile = { ...VALID_SLICE, header: { ...VALID_SLICE.header, travellers: '', roomType: '', duration: '', headline: '' } };
    expect(validateExtraction(tile).header.headline).toBe('');
  });

  it('throws when header.headline is missing', () => {
    const { headline: _h, ...noHeadline } = VALID_SLICE.header;
    expect(() => validateExtraction({ ...VALID_SLICE, header: noHeadline })).toThrow();
  });

  it('throws when pricedLines is missing', () => {
    const { pricedLines: _p, ...noPriced } = VALID_SLICE;
    expect(() => validateExtraction(noPriced)).toThrow();
  });

  it('throws when itinerary item has invalid type', () => {
    const invalid = {
      ...VALID_SLICE,
      itinerary: [{ day: 1, type: 'unknown-type', text: 'foo', sliceIndex: 0 }],
    };
    expect(() => validateExtraction(invalid)).toThrow();
  });

  it('throws when candidateGhost has invalid category', () => {
    const invalid = {
      ...VALID_SLICE,
      candidateGhosts: [{ category: 'invented-category', sourceText: 'foo', sliceIndex: 0 }],
    };
    expect(() => validateExtraction(invalid)).toThrow();
  });

  it('throws when day is not a positive integer', () => {
    const invalid = {
      ...VALID_SLICE,
      itinerary: [{ day: 0, type: 'hotel', text: 'foo', sliceIndex: 0 }],
    };
    expect(() => validateExtraction(invalid)).toThrow();
  });
});
