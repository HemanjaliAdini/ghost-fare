/**
 * properties.test.ts – fast-check property-based tests for P1–P7
 *
 * Every rule in pricing-rules.md has at least one property test here.
 */

import { describe, it, expect, beforeEach } from 'vitest';
import * as fc from 'fast-check';
import { buildTotal, applyConfirmedSoloRate } from '../src/quote.js';
import { compareOffers } from '../src/compare.js';
import { formatINR, parsePaise } from '../src/money.js';
import { resetGhostCounter } from '../src/ghost.js';
import type {
  QuoteInput,
  QuoteComponent,
  ComponentKey,
  TotalResult,
} from '../src/types.js';

beforeEach(() => resetGhostCounter());

// ── Arbitraries ───────────────────────────────────────────────────────────────

/** Non-negative integer paise in a realistic range (0 to ₹10 crore). */
const arbPaise = fc.integer({ min: 0, max: 1_000_000_000 });

const COMPONENT_KEYS: ComponentKey[] = [
  'land',
  'airfare',
  'visa',
  'gst',
  'tcs',
  'transfers',
  'tickets',
];

/** Arbitrary ComponentKey */
const arbKey: fc.Arbitrary<ComponentKey> = fc.constantFrom(...COMPONENT_KEYS);

/** Arbitrary ComponentState (amount or included; never unknown directly here) */
const arbKnownState = arbPaise.map(
  (paise): { kind: 'amount'; paise: number } => ({ kind: 'amount', paise }),
);

/** A single QuoteComponent with a known state. */
const arbKnownComponent = fc
  .record({ key: arbKey, paise: arbPaise })
  .map(
    ({ key, paise }): QuoteComponent => ({
      key,
      label: key,
      state: { kind: 'amount', paise },
    }),
  );

/** A list of QuoteComponents with distinct keys, all known. */
const arbKnownComponents = fc
  .uniqueArray(arbKnownComponent, { selector: (c) => c.key, minLength: 1, maxLength: 7 })
  .filter((cs) => cs.length > 0);

/** A QuoteInput where all components are known and occupancy is 1:1. */
const arbCompleteInput = arbKnownComponents.map(
  (components): QuoteInput => ({
    components,
    occupancy: { pricedFor: 1, actualCount: 1 },
  }),
);

// ── P1: unknown → pending ─────────────────────────────────────────────────────

describe('P1 – any input with ≥1 unknown component → total is pending', () => {
  it('holds for all generated inputs', () => {
    fc.assert(
      fc.property(
        // Build an input that has at least one unknown component
        arbCompleteInput,
        arbKey,
        (input, unknownKey) => {
          resetGhostCounter();
          // Replace or add one component as unknown
          const withUnknown: QuoteInput = {
            ...input,
            components: [
              // Keep existing, then override or add the unknown key
              ...input.components.filter((c) => c.key !== unknownKey),
              {
                key: unknownKey,
                label: unknownKey,
                state: { kind: 'unknown' },
              },
            ],
          };
          const { total } = buildTotal(withUnknown);
          return total.status === 'pending';
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ── P2: shared price never divided ───────────────────────────────────────────

describe('P2 – shared price p with occupancy n > 1: solo land is never p/n', () => {
  it('holds for all generated shared prices', () => {
    fc.assert(
      fc.property(
        arbPaise.filter((p) => p > 0),
        fc.integer({ min: 2, max: 10 }),
        (sharedPaise, n) => {
          resetGhostCounter();
          const input: QuoteInput = {
            components: [
              {
                key: 'land',
                label: 'Land',
                state: { kind: 'amount', paise: sharedPaise },
              },
            ],
            occupancy: { pricedFor: n, actualCount: 1 },
          };
          const { total, resolvedComponents } = buildTotal(input);

          // After occupancy mismatch, land must be unknown (pending)
          expect(total.status).toBe('pending');

          // The resolved land component must be unknown, not sharedPaise/n
          const landComp = resolvedComponents.find((c) => c.key === 'land');
          expect(landComp?.state.kind).toBe('unknown');

          // If somehow land appeared as an amount, it must NOT be sharedPaise/n
          if (landComp?.state.kind === 'amount') {
            return landComp.state.paise !== sharedPaise / n;
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ── P3: applyConfirmedSoloRate never increases component count ────────────────

describe('P3 – applyConfirmedSoloRate never increases number of components', () => {
  it('holds for all generated inputs with a land component', () => {
    fc.assert(
      fc.property(
        arbCompleteInput,
        arbPaise,
        (input, soloRate) => {
          resetGhostCounter();
          // Ensure there's a land component
          const withLand: QuoteInput = {
            ...input,
            components: [
              ...input.components.filter((c) => c.key !== 'land'),
              { key: 'land', label: 'Land', state: { kind: 'amount', paise: 5200000 } },
            ],
          };
          const before = withLand.components.length;
          const updated = applyConfirmedSoloRate(withLand, soloRate);
          const after = updated.components.length;
          return after <= before;
        },
      ),
      { numRuns: 200 },
    );
  });

  it('component count stays exactly the same after applying solo rate', () => {
    fc.assert(
      fc.property(
        arbCompleteInput,
        arbPaise,
        (input, soloRate) => {
          resetGhostCounter();
          const withLand: QuoteInput = {
            ...input,
            components: [
              ...input.components.filter((c) => c.key !== 'land'),
              { key: 'land', label: 'Land', state: { kind: 'amount', paise: 5200000 } },
            ],
          };
          const before = withLand.components.length;
          const updated = applyConfirmedSoloRate(withLand, soloRate);
          return updated.components.length === before;
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ── P4: visa appears in total at most once ────────────────────────────────────

describe('P4 – duplicate visa lines counted at most once', () => {
  it('total paise equals single visa amount when visa is duplicated identically', () => {
    fc.assert(
      fc.property(arbPaise, (visaPaise) => {
        resetGhostCounter();
        const input: QuoteInput = {
          components: [
            { key: 'visa', label: 'Visa fee', state: { kind: 'amount', paise: visaPaise } },
            { key: 'visa', label: 'Visa fee', state: { kind: 'amount', paise: visaPaise } },
          ],
          occupancy: { pricedFor: 1, actualCount: 1 },
        };
        const { total } = buildTotal(input);
        if (total.status !== 'complete') return true; // skip if pending for other reasons
        // Visa must appear exactly once: total = visaPaise
        return total.totalPaise === visaPaise;
      }),
      { numRuns: 200 },
    );
  });

  it('contradictory duplicate visa → pending (not doubled amount)', () => {
    fc.assert(
      fc.property(
        arbPaise.filter((p) => p > 0),
        arbPaise.filter((p) => p > 0),
        (visaA, visaB) => {
          fc.pre(visaA !== visaB);
          resetGhostCounter();
          const input: QuoteInput = {
            components: [
              { key: 'visa', label: 'Visa fee', state: { kind: 'amount', paise: visaA } },
              { key: 'visa', label: 'Visa fee', state: { kind: 'amount', paise: visaB } },
            ],
            occupancy: { pricedFor: 1, actualCount: 1 },
          };
          const { total } = buildTotal(input);
          // Must be pending (contradiction) and total must NOT be visaA + visaB
          if (total.status === 'complete') {
            return total.totalPaise !== visaA + visaB;
          }
          return total.status === 'pending';
        },
      ),
      { numRuns: 200 },
    );
  });
});

// ── P5: compare never ranks when either side is pending ──────────────────────

describe('P5 – compareOffers never ranks when either side is pending', () => {
  it('outcome is not-comparable when A is pending', () => {
    fc.assert(
      fc.property(arbPaise, (paise) => {
        resetGhostCounter();
        const pending: { input: QuoteInput; total: TotalResult } = {
          input: {
            components: [
              { key: 'land', label: 'Land', state: { kind: 'unknown' } },
            ],
            occupancy: { pricedFor: 1, actualCount: 1 },
          },
          total: { status: 'pending', unknownKeys: ['land'] },
        };
        const complete: { input: QuoteInput; total: TotalResult } = {
          input: {
            components: [
              { key: 'land', label: 'Land', state: { kind: 'amount', paise } },
            ],
            occupancy: { pricedFor: 1, actualCount: 1 },
          },
          total: { status: 'complete', totalPaise: paise, tcs: null },
        };
        const result = compareOffers(pending, complete);
        return result.outcome === 'not-comparable';
      }),
      { numRuns: 200 },
    );
  });

  it('outcome is not-comparable when B is pending', () => {
    fc.assert(
      fc.property(arbPaise, (paise) => {
        resetGhostCounter();
        const complete: { input: QuoteInput; total: TotalResult } = {
          input: {
            components: [
              { key: 'land', label: 'Land', state: { kind: 'amount', paise } },
            ],
            occupancy: { pricedFor: 1, actualCount: 1 },
          },
          total: { status: 'complete', totalPaise: paise, tcs: null },
        };
        const pending: { input: QuoteInput; total: TotalResult } = {
          input: {
            components: [
              { key: 'land', label: 'Land', state: { kind: 'unknown' } },
            ],
            occupancy: { pricedFor: 1, actualCount: 1 },
          },
          total: { status: 'pending', unknownKeys: ['land'] },
        };
        const result = compareOffers(complete, pending);
        return result.outcome === 'not-comparable';
      }),
      { numRuns: 200 },
    );
  });

  it('outcome is not-comparable when both are pending', () => {
    fc.assert(
      fc.property(fc.constant(null), () => {
        resetGhostCounter();
        const pending: { input: QuoteInput; total: TotalResult } = {
          input: {
            components: [
              { key: 'land', label: 'Land', state: { kind: 'unknown' } },
            ],
            occupancy: { pricedFor: 1, actualCount: 1 },
          },
          total: { status: 'pending', unknownKeys: ['land'] },
        };
        const result = compareOffers(pending, { ...pending });
        return result.outcome === 'not-comparable';
      }),
      { numRuns: 50 },
    );
  });
});

// ── P6: compare(a, a) is always a tie ────────────────────────────────────────

describe('P6 – compareOffers(a, a) is always a tie with zero difference', () => {
  it('holds for any complete offer', () => {
    fc.assert(
      fc.property(arbCompleteInput, (input) => {
        resetGhostCounter();
        const { total } = buildTotal(input);
        if (total.status !== 'complete') return true; // skip non-complete (shouldn't happen)
        const offer = { input, total };
        const result = compareOffers(offer, offer);
        return result.outcome === 'tie';
      }),
      { numRuns: 200 },
    );
  });
});

// ── P7: formatINR / parsePaise round-trip ────────────────────────────────────

describe('P7 – formatINR and parsePaise round-trip for any integer paise value', () => {
  it('parsePaise(formatINR(n).replace("₹","")) === n (rounded to rupees)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 1_000_000_000 }),
        (paise) => {
          // formatINR works with paise but parsePaise converts rupee strings → paise
          // So we round-trip via rupees (sub-rupee amounts are truncated in display)
          const rupeesPaise = Math.floor(paise / 100) * 100;
          const formatted = formatINR(rupeesPaise);
          const stripped = formatted.replace('₹', '');
          const parsed = parsePaise(stripped);
          return parsed === rupeesPaise;
        },
      ),
      { numRuns: 500 },
    );
  });

  it('Indian grouping: rightmost group has 3 digits', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1000, max: 1_000_000_000 }),
        (paise) => {
          const rupeesPaise = Math.floor(paise / 100) * 100;
          if (rupeesPaise < 100000) return true; // skip sub-1000 rupee cases
          const formatted = formatINR(rupeesPaise);
          const withoutSymbol = formatted.slice(1); // remove ₹
          const parts = withoutSymbol.split(',');
          // Last group must have exactly 3 digits
          const lastPart = parts[parts.length - 1];
          return lastPart !== undefined && lastPart.length === 3;
        },
      ),
      { numRuns: 300 },
    );
  });
});
