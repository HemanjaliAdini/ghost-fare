/**
 * compare.test.ts – unit tests for compareOffers (R5)
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { compareOffers } from '../src/compare.js';
import { buildTotal } from '../src/quote.js';
import { resetGhostCounter } from '../src/ghost.js';
import type { QuoteInput, TotalResult } from '../src/types.js';

beforeEach(() => resetGhostCounter());

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeComplete(paise: number): { input: QuoteInput; total: TotalResult } {
  const input: QuoteInput = {
    components: [
      { key: 'land', label: 'Land', state: { kind: 'amount', paise } },
    ],
    occupancy: { pricedFor: 1, actualCount: 1 },
  };
  const { total } = buildTotal(input);
  return { input, total };
}

function makePending(): { input: QuoteInput; total: TotalResult } {
  const input: QuoteInput = {
    components: [
      { key: 'land', label: 'Land', state: { kind: 'unknown' } },
    ],
    occupancy: { pricedFor: 1, actualCount: 1 },
  };
  const { total } = buildTotal(input);
  return { input, total };
}

// ── R5.1 – ranking ────────────────────────────────────────────────────────────

describe('R5.1 – ranking complete offers', () => {
  it('identifies the cheaper offer when A is cheaper', () => {
    const a = makeComplete(8250000); // ₹82,500
    const b = makeComplete(10150000); // ₹1,01,500
    const result = compareOffers(a, b);
    expect(result.outcome).toBe('a-cheaper');
    if (result.outcome === 'a-cheaper') {
      expect(result.differencePaise).toBe(1900000);
    }
  });

  it('identifies the cheaper offer when B is cheaper', () => {
    const a = makeComplete(10150000);
    const b = makeComplete(8250000);
    const result = compareOffers(a, b);
    expect(result.outcome).toBe('b-cheaper');
    if (result.outcome === 'b-cheaper') {
      expect(result.differencePaise).toBe(1900000);
    }
  });

  it('detects a tie', () => {
    const a = makeComplete(8450000);
    const b = makeComplete(8450000);
    const result = compareOffers(a, b);
    expect(result.outcome).toBe('tie');
  });
});

// ── R5.2 – not-comparable ─────────────────────────────────────────────────────

describe('R5.2 – not-comparable', () => {
  it('returns not-comparable when A is pending', () => {
    const a = makePending();
    const b = makeComplete(8450000);
    const result = compareOffers(a, b);
    expect(result.outcome).toBe('not-comparable');
    if (result.outcome === 'not-comparable') {
      expect(result.missingA).toContain('land');
    }
  });

  it('returns not-comparable when B is pending', () => {
    const a = makeComplete(8450000);
    const b = makePending();
    const result = compareOffers(a, b);
    expect(result.outcome).toBe('not-comparable');
    if (result.outcome === 'not-comparable') {
      expect(result.missingB).toContain('land');
    }
  });

  it('returns not-comparable when both are pending', () => {
    const a = makePending();
    const b = makePending();
    const result = compareOffers(a, b);
    expect(result.outcome).toBe('not-comparable');
  });

  it('returns not-comparable when component sets differ', () => {
    const a: { input: QuoteInput; total: TotalResult } = {
      input: {
        components: [
          { key: 'land', label: 'Land', state: { kind: 'amount', paise: 5200000 } },
          { key: 'visa', label: 'Visa', state: { kind: 'amount', paise: 250000 } },
        ],
        occupancy: { pricedFor: 1, actualCount: 1 },
      },
      total: { status: 'complete', totalPaise: 5450000, tcs: null },
    };
    const b: { input: QuoteInput; total: TotalResult } = {
      input: {
        components: [
          { key: 'land', label: 'Land', state: { kind: 'amount', paise: 9900000 } },
          // no visa
        ],
        occupancy: { pricedFor: 1, actualCount: 1 },
      },
      total: { status: 'complete', totalPaise: 9900000, tcs: null },
    };
    const result = compareOffers(a, b);
    expect(result.outcome).toBe('not-comparable');
  });
});

// ── R5.3 – break-even ────────────────────────────────────────────────────────

describe('R5.3 – break-even', () => {
  it('returns break-even when A has one extra unknown component', () => {
    // A: land 50,000 + unknown visa; B: land 55,000 (no visa)
    // For A to match B, visa must cost 5,000 (500000 paise)
    const a: { input: QuoteInput; total: TotalResult } = {
      input: {
        components: [
          { key: 'land', label: 'Land', state: { kind: 'amount', paise: 5000000 } },
          { key: 'visa', label: 'Visa', state: { kind: 'unknown' } },
        ],
        occupancy: { pricedFor: 1, actualCount: 1 },
      },
      total: { status: 'complete', totalPaise: 5000000, tcs: null },
    };
    const b: { input: QuoteInput; total: TotalResult } = {
      input: {
        components: [
          { key: 'land', label: 'Land', state: { kind: 'amount', paise: 5500000 } },
        ],
        occupancy: { pricedFor: 1, actualCount: 1 },
      },
      total: { status: 'complete', totalPaise: 5500000, tcs: null },
    };
    const result = compareOffers(a, b);
    expect(result.outcome).toBe('break-even');
    if (result.outcome === 'break-even') {
      expect(result.unknownKey).toBe('visa');
      expect(result.breakEvenPaise).toBe(500000);
    }
  });
});
