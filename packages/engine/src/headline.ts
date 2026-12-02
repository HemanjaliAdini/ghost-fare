/**
 * headline.ts – reads the headline price of a quote: the amount, whether it is
 * per person, per couple or a total, and its currency. The amount is returned
 * exactly as written. A per-couple price is never halved (pricing rule 3).
 */
import { parseAmount } from './money.js';

export type HeadlineBasis = 'per-person' | 'per-couple' | 'total' | 'unknown';
export type Currency = 'INR' | 'JPY' | 'USD' | 'EUR' | 'GBP' | 'unknown';

export interface Headline {
  /** Amount in paise (or the smallest unit ×100 for other currencies; only compared within one currency). */
  paise: number;
  basis: HeadlineBasis;
  currency: Currency;
}

const PER_PERSON = /(?:\bper\s*(?:person|adult|pax|head|traveller|traveler)\b|\/\s*(?:person|adult|pax|head|pp)\b|\beach\b|\bpp\b)/i;
const PER_COUPLE = /(?:\bper\s*(?:couple|pair|room|double|twin)\b|\/\s*(?:couple|pair|room)\b|\bfor\s+(?:2|two|both)\b|\bfor\s+(?:the\s+)?couple\b|\bcouple\b)/i;
const TOTAL = /\b(?:total|grand\s+total|in\s+all|overall|all[- ]in)\b/i;

/** The currency a piece of text is written in, from its symbol or code. */
export function currencyOf(text: string): Currency {
  if (/₹|\brs\.?(?=\s|\d)|\binr\b/i.test(text)) return 'INR';
  if (/¥|\bjpy\b|\byen\b/i.test(text)) return 'JPY';
  if (/\$|\busd\b/i.test(text)) return 'USD';
  if (/€|\beur\b/i.test(text)) return 'EUR';
  if (/£|\bgbp\b/i.test(text)) return 'GBP';
  return 'unknown';
}

export function basisOf(text: string): HeadlineBasis {
  // Per person is checked first: "per person for a couple" is still per person.
  if (PER_PERSON.test(text)) return 'per-person';
  if (PER_COUPLE.test(text)) return 'per-couple';
  if (TOTAL.test(text)) return 'total';
  return 'unknown';
}

/**
 * parseHeadline – "₹1,30,329/-", "Rs 1,30,329 per person", "INR 1.3 lakh pp",
 * "₹2,60,658 per couple", "Total ₹2,65,659". Returns null when no amount with a
 * rupee or other currency marker can be read.
 */
export function parseHeadline(headline: string): Headline | null {
  if (!headline) return null;
  const currency = currencyOf(headline);
  if (currency === 'unknown') return null;
  const m = /(?:₹|¥|\$|€|£|\brs\.?|\binr\b|\bjpy\b|\busd\b|\beur\b|\bgbp\b)\s*(\d[\d,]*(?:\.\d+)?)\s*(lakhs?|lacs?|l|k|crores?|cr)?(?![\p{L}\d])/iu.exec(headline);
  if (!m?.[1]) return null;
  // Read the number with the rupee grammar, so Indian grouping and "lakh" work the same everywhere.
  const parsed = parseAmount(`${m[1]}${m[2] ? ' ' + m[2] : ''}`);
  if (!parsed.ok) return null;
  return { paise: parsed.paise, basis: basisOf(headline), currency };
}
