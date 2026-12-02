/**
 * money.test.ts – unit tests for parsePaise and formatINR (R6, P7)
 */

import { describe, it, expect } from 'vitest';
import { parsePaise, formatINR } from '../src/money.js';

describe('parsePaise', () => {
  it('parses a plain integer string as rupees → paise', () => {
    expect(parsePaise('1')).toBe(100);
    expect(parsePaise('130329')).toBe(13032900);
  });

  it('strips Indian grouping commas', () => {
    expect(parsePaise('1,30,329')).toBe(13032900);
    expect(parsePaise('52,000')).toBe(5200000);
  });

  it('strips leading ₹ symbol', () => {
    expect(parsePaise('₹1,30,329')).toBe(13032900);
  });

  it('accepts ".00" suffix', () => {
    expect(parsePaise('1,30,329.00')).toBe(13032900);
    expect(parsePaise('52000.00')).toBe(5200000);
  });

  it('accepts "0"', () => {
    expect(parsePaise('0')).toBe(0);
  });

  it('throws on negative input', () => {
    expect(() => parsePaise('-500')).toThrow(RangeError);
  });

  it('throws on decimal (non-whole-rupee) input', () => {
    expect(() => parsePaise('1.50')).toThrow(RangeError);
  });

  it('throws on alphabetic input', () => {
    expect(() => parsePaise('abc')).toThrow(RangeError);
  });

  it('throws on empty string', () => {
    expect(() => parsePaise('')).toThrow(RangeError);
  });
});

describe('formatINR', () => {
  it('formats 0 paise as ₹0', () => {
    expect(formatINR(0)).toBe('₹0');
  });

  it('formats amounts under 1000 rupees without commas', () => {
    expect(formatINR(100)).toBe('₹1');
    expect(formatINR(99900)).toBe('₹999');
  });

  it('formats ₹1,000 (100000 paise)', () => {
    expect(formatINR(100000)).toBe('₹1,000');
  });

  it('formats ₹52,000 (5200000 paise)', () => {
    expect(formatINR(5200000)).toBe('₹52,000');
  });

  it('formats ₹1,30,329 (13032900 paise)', () => {
    expect(formatINR(13032900)).toBe('₹1,30,329');
  });

  it('formats ₹10,00,000 (100000000 paise)', () => {
    expect(formatINR(100000000)).toBe('₹10,00,000');
  });

  it('formats ₹1,00,00,000 (1000000000 paise)', () => {
    expect(formatINR(1000000000)).toBe('₹1,00,00,000');
  });

  it('throws on negative paise', () => {
    expect(() => formatINR(-1)).toThrow(RangeError);
  });

  it('throws on non-integer paise', () => {
    expect(() => formatINR(1.5)).toThrow(RangeError);
  });

  it('round-trips: formatINR → strip ₹ → parsePaise → paise value preserved', () => {
    const cases = [0, 100, 100000, 5200000, 13032900, 9999900];
    for (const paise of cases) {
      const formatted = formatINR(paise);
      const stripped = formatted.replace('₹', '');
      // parsePaise treats input as rupees, so compare rupee amounts
      const rupees = Math.floor(paise / 100);
      expect(parsePaise(stripped)).toBe(rupees * 100);
    }
  });
});
