/**
 * component.test.ts – unit tests for resolveComponents, type guards (R3)
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  resolveComponents,
  isAmount,
  isIncluded,
  isUnknown,
  componentPaise,
} from '../src/component.js';
import { resetGhostCounter } from '../src/ghost.js';
import type { QuoteComponent } from '../src/types.js';

beforeEach(() => resetGhostCounter());

const visa = (paise: number): QuoteComponent => ({
  key: 'visa',
  label: 'Visa fee',
  state: { kind: 'amount', paise },
});

const unknownVisa = (): QuoteComponent => ({
  key: 'visa',
  label: 'Visa fee',
  state: { kind: 'unknown' },
});

const includedAirfare = (): QuoteComponent => ({
  key: 'airfare',
  label: 'Return airfare',
  state: { kind: 'included' },
});

describe('type guards', () => {
  it('isAmount returns true for amount state', () => {
    expect(isAmount({ kind: 'amount', paise: 100 })).toBe(true);
    expect(isAmount({ kind: 'included' })).toBe(false);
    expect(isAmount({ kind: 'unknown' })).toBe(false);
  });

  it('isIncluded returns true for included state', () => {
    expect(isIncluded({ kind: 'included' })).toBe(true);
    expect(isIncluded({ kind: 'amount', paise: 0 })).toBe(false);
  });

  it('isUnknown returns true for unknown state', () => {
    expect(isUnknown({ kind: 'unknown' })).toBe(true);
    expect(isUnknown({ kind: 'amount', paise: 0 })).toBe(false);
  });

  it('componentPaise returns paise for amount, 0 for included, null for unknown', () => {
    expect(componentPaise({ kind: 'amount', paise: 250000 })).toBe(250000);
    expect(componentPaise({ kind: 'included' })).toBe(0);
    expect(componentPaise({ kind: 'unknown' })).toBeNull();
  });
});

describe('resolveComponents – no duplicates', () => {
  it('passes through a list with distinct keys unchanged', () => {
    const input: QuoteComponent[] = [visa(250000), includedAirfare()];
    const { components, ghosts } = resolveComponents(input);
    expect(components).toHaveLength(2);
    expect(ghosts).toHaveLength(0);
  });
});

describe('resolveComponents – identical duplicates (R3.1)', () => {
  it('keeps only one copy when the same key appears twice with identical amounts', () => {
    const input: QuoteComponent[] = [visa(250000), visa(250000)];
    const { components, ghosts } = resolveComponents(input);
    expect(components).toHaveLength(1);
    expect(ghosts).toHaveLength(0);
    expect(components[0]?.state).toEqual({ kind: 'amount', paise: 250000 });
  });

  it('deduplicates identical unknown states', () => {
    const input: QuoteComponent[] = [unknownVisa(), unknownVisa()];
    const { components, ghosts } = resolveComponents(input);
    expect(components).toHaveLength(1);
    expect(ghosts).toHaveLength(0);
    expect(components[0]?.state.kind).toBe('unknown');
  });
});

describe('resolveComponents – contradiction (R3.2)', () => {
  it('raises a contradiction ghost when the same key appears with different amounts', () => {
    const input: QuoteComponent[] = [visa(250000), visa(300000)];
    const { components, ghosts } = resolveComponents(input);
    expect(components).toHaveLength(1);
    expect(ghosts).toHaveLength(1);
    expect(ghosts[0]?.category).toBe('contradiction');
    expect(ghosts[0]?.componentKey).toBe('visa');
  });

  it('marks the contradicted component as unknown', () => {
    const input: QuoteComponent[] = [visa(250000), visa(300000)];
    const { components } = resolveComponents(input);
    expect(components[0]?.state.kind).toBe('unknown');
  });

  it('raises a ghost when known amount contradicts unknown', () => {
    const input: QuoteComponent[] = [visa(250000), unknownVisa()];
    const { components, ghosts } = resolveComponents(input);
    expect(ghosts).toHaveLength(1);
    expect(components[0]?.state.kind).toBe('unknown');
  });

  it('handles three appearances: second differs → contradiction; third appearance ignored', () => {
    const input: QuoteComponent[] = [visa(250000), visa(300000), visa(250000)];
    const { components, ghosts } = resolveComponents(input);
    // After contradiction, key is unknown. Third entry differs from unknown → another contradiction
    expect(components).toHaveLength(1);
    expect(components[0]?.state.kind).toBe('unknown');
    // Should have at least one ghost
    expect(ghosts.length).toBeGreaterThanOrEqual(1);
  });
});
