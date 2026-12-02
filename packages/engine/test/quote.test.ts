/**
 * quote.test.ts – unit tests for buildTotal and applyConfirmedSoloRate
 * (R1, R2, R3, R4)
 */

import { describe, it, expect, beforeEach } from 'vitest';
import { buildTotal, applyConfirmedSoloRate } from '../src/quote.js';
import { resetGhostCounter } from '../src/ghost.js';
import type { QuoteInput, QuoteComponent } from '../src/types.js';

beforeEach(() => resetGhostCounter());

// ── Helpers ──────────────────────────────────────────────────────────────────

function makeInput(
  overrides: Partial<QuoteInput> & { components: QuoteComponent[] },
): QuoteInput {
  return {
    occupancy: { pricedFor: 1, actualCount: 1 },
    ...overrides,
  };
}

const land = (paise: number): QuoteComponent => ({
  key: 'land',
  label: 'Solo land rate',
  state: { kind: 'amount', paise },
});

const unknownLand = (): QuoteComponent => ({
  key: 'land',
  label: 'Solo land rate',
  state: { kind: 'unknown' },
});

const airfare = (paise: number): QuoteComponent => ({
  key: 'airfare',
  label: 'Return airfare',
  state: { kind: 'amount', paise },
});

const includedAirfare = (): QuoteComponent => ({
  key: 'airfare',
  label: 'Return airfare',
  state: { kind: 'included' },
});

const visa = (paise: number): QuoteComponent => ({
  key: 'visa',
  label: 'Visa fee',
  state: { kind: 'amount', paise },
});

const tcs = (paise: number): QuoteComponent => ({
  key: 'tcs',
  label: 'TCS',
  state: { kind: 'amount', paise },
});

// ── R1: component states ──────────────────────────────────────────────────────

describe('R1 – component states', () => {
  it('returns complete when all components are known', () => {
    const input = makeInput({
      components: [land(5200000), airfare(3000000), visa(250000)],
    });
    const { total } = buildTotal(input);
    expect(total.status).toBe('complete');
    if (total.status === 'complete') {
      expect(total.totalPaise).toBe(8450000);
    }
  });

  it('returns pending when any component is unknown (R1.2)', () => {
    const input = makeInput({
      components: [unknownLand(), airfare(3000000), visa(250000)],
    });
    const { total } = buildTotal(input);
    expect(total.status).toBe('pending');
    if (total.status === 'pending') {
      expect(total.unknownKeys).toContain('land');
    }
  });

  it('never treats unknown as 0 (R1.3)', () => {
    const input = makeInput({ components: [unknownLand()] });
    const { total } = buildTotal(input);
    // If it were treated as 0, status would be 'complete' with totalPaise 0
    expect(total.status).toBe('pending');
  });

  it('treats `included` as confirmed zero', () => {
    const input = makeInput({
      components: [land(5200000), includedAirfare(), visa(250000)],
    });
    const { total } = buildTotal(input);
    expect(total.status).toBe('complete');
    if (total.status === 'complete') {
      expect(total.totalPaise).toBe(5450000);
    }
  });

  it('a total of 0 is valid when all components are included', () => {
    const input = makeInput({
      components: [
        { key: 'land', label: 'Land', state: { kind: 'included' } },
        { key: 'airfare', label: 'Airfare', state: { kind: 'included' } },
      ],
    });
    const { total } = buildTotal(input);
    expect(total.status).toBe('complete');
    if (total.status === 'complete') {
      expect(total.totalPaise).toBe(0);
    }
  });
});

// ── R2: occupancy ──────────────────────────────────────────────────────────────

describe('R2 – occupancy', () => {
  it('raises occupancy ghost when pricedFor > actualCount (R2.1)', () => {
    const input = makeInput({
      components: [land(5200000)],
      occupancy: { pricedFor: 2, actualCount: 1 },
    });
    const { ghosts, total } = buildTotal(input);
    expect(total.status).toBe('pending');
    expect(ghosts.some((g) => g.category === 'occupancy')).toBe(true);
  });

  it('marks land as unknown when occupancy mismatch; does NOT divide (R2.2)', () => {
    const sharedPrice = 5200000; // ₹52,000 × 100 paise
    const input = makeInput({
      components: [land(sharedPrice)],
      occupancy: { pricedFor: 2, actualCount: 1 },
    });
    const { total } = buildTotal(input);
    expect(total.status).toBe('pending');
    // The halved value would be 2600000; we must NOT see it in the result
    if (total.status === 'pending') {
      expect(total.unknownKeys).toContain('land');
    }
  });

  it('replaces shared land with confirmed solo rate (R2.3)', () => {
    const soloRate = 4600000;
    const input = makeInput({
      components: [land(5200000)],
      occupancy: { pricedFor: 2, actualCount: 1 },
    });
    const updated = applyConfirmedSoloRate(input, soloRate);
    const { total } = buildTotal(updated);
    expect(total.status).toBe('complete');
    if (total.status === 'complete') {
      expect(total.totalPaise).toBe(soloRate);
    }
  });

  it('confirmed solo rate equal to shared per-person is accepted (R2.4)', () => {
    const sharedRate = 5200000;
    const input = makeInput({
      components: [land(sharedRate)],
      occupancy: { pricedFor: 2, actualCount: 1 },
    });
    // Agency confirms solo rate equals shared rate
    const updated = applyConfirmedSoloRate(input, sharedRate);
    const { total } = buildTotal(updated);
    expect(total.status).toBe('complete');
    if (total.status === 'complete') {
      expect(total.totalPaise).toBe(sharedRate);
    }
  });

  it('no occupancy ghost when pricedFor equals actualCount', () => {
    const input = makeInput({
      components: [land(5200000)],
      occupancy: { pricedFor: 1, actualCount: 1 },
    });
    const { ghosts } = buildTotal(input);
    expect(ghosts.some((g) => g.category === 'occupancy')).toBe(false);
  });
});

// ── R3: single counting ───────────────────────────────────────────────────────

describe('R3 – single counting', () => {
  it('counts visa once even when supplied twice with same amount (R3.1)', () => {
    const input = makeInput({
      components: [
        land(5200000),
        visa(250000),
        visa(250000), // duplicate
      ],
    });
    const { total } = buildTotal(input);
    expect(total.status).toBe('complete');
    if (total.status === 'complete') {
      expect(total.totalPaise).toBe(5450000); // land + visa once
    }
  });

  it('raises contradiction ghost for duplicate with different amounts (R3.2)', () => {
    const input = makeInput({
      components: [land(5200000), visa(250000), visa(300000)],
    });
    const { ghosts, total } = buildTotal(input);
    expect(ghosts.some((g) => g.category === 'contradiction')).toBe(true);
    expect(total.status).toBe('pending');
  });
});

// ── R4: taxes ─────────────────────────────────────────────────────────────────

describe('R4 – taxes', () => {
  it('shows TCS separately in the total result (R4.1)', () => {
    const input = makeInput({
      components: [land(5200000), tcs(312000)],
    });
    const { total } = buildTotal(input);
    expect(total.status).toBe('complete');
    if (total.status === 'complete') {
      expect(total.tcs).toBe(312000);
      expect(total.totalPaise).toBe(5512000);
    }
  });

  it('raises tax-treatment ghost when headline × occupancy ≠ preTaxLandTotal (R4.2)', () => {
    const input = makeInput({
      components: [land(5200000)],
      occupancy: { pricedFor: 2, actualCount: 1 },
      headlinePerPerson: 2500000, // ₹25,000 per person
      preTaxLandTotal: 5200000,  // but 2 × 25000 = 50000 ≠ 52000
    });
    const { ghosts } = buildTotal(input);
    expect(ghosts.some((g) => g.category === 'tax-treatment')).toBe(true);
  });

  it('no tax-treatment ghost when headline × occupancy matches preTaxLandTotal within ₹1', () => {
    const input = makeInput({
      components: [land(5200000)],
      occupancy: { pricedFor: 2, actualCount: 2 },
      headlinePerPerson: 2600000,
      preTaxLandTotal: 5200000,
    });
    const { ghosts } = buildTotal(input);
    expect(ghosts.some((g) => g.category === 'tax-treatment')).toBe(false);
  });
});

// ── applyConfirmedSoloRate ────────────────────────────────────────────────────

describe('applyConfirmedSoloRate', () => {
  it('replaces land, does not add a new component (R2.3)', () => {
    const input = makeInput({
      components: [land(5200000), visa(250000)],
      occupancy: { pricedFor: 2, actualCount: 1 },
    });
    const updated = applyConfirmedSoloRate(input, 4600000);
    // Component count must stay the same
    expect(updated.components).toHaveLength(2);
    const landComp = updated.components.find((c) => c.key === 'land');
    expect(landComp?.state).toEqual({ kind: 'amount', paise: 4600000 });
  });

  it('returns input unchanged when there is no land component', () => {
    const input = makeInput({ components: [visa(250000)] });
    const updated = applyConfirmedSoloRate(input, 4600000);
    expect(updated).toBe(input);
  });
});
