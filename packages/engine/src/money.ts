/**
 * money.ts – INR paise utilities (R6)
 *
 * Rule: money is always stored as integer paise.
 * Display uses Indian digit grouping: ₹1,30,329.
 */

/**
 * parsePaise – converts a string representation of an INR amount to integer paise.
 *
 * Accepts:
 *   - Plain integers:            "130329"
 *   - Indian-grouped integers:   "1,30,329"
 *   - With trailing ".00":       "1,30,329.00"
 *
 * Throws if the value is negative, non-integer after stripping commas,
 * or not a finite number.
 */
export function parsePaise(input: string): number {
  // Strip leading/trailing whitespace and the ₹ symbol if present
  const cleaned = input.trim().replace(/^₹/, '').replace(/,/g, '');

  // Allow optional ".00" suffix (whole rupee amounts may be written this way)
  const match = /^(\d+)(?:\.00)?$/.exec(cleaned);
  if (match === null) {
    throw new RangeError(`parsePaise: invalid input "${input}"`);
  }

  // match[1] is guaranteed to be a string of digits here
  // eslint-disable-next-line @typescript-eslint/no-non-null-assertion
  const rupees = parseInt(match[1]!, 10);

  if (!Number.isFinite(rupees) || rupees < 0) {
    throw new RangeError(`parsePaise: value must be a non-negative integer, got "${input}"`);
  }

  // We store in paise; for now the input is assumed to be in rupees.
  // The caller is responsible for supplying paise directly when working
  // with internal values, or rupee strings when parsing from display.
  //
  // This function converts rupee strings → paise.
  return rupees * 100;
}

/**
 * parsePaiseRaw – converts an integer paise value given as a string
 * (no rupee grouping, no symbol) to a number.  Used internally and in tests
 * when the raw paise integer is already known.
 */
export function parsePaiseRaw(input: string): number {
  const cleaned = input.trim();
  if (!/^\d+$/.test(cleaned)) {
    throw new RangeError(`parsePaiseRaw: expected a string of digits, got "${input}"`);
  }
  const n = parseInt(cleaned, 10);
  if (!Number.isFinite(n) || n < 0) {
    throw new RangeError(`parsePaiseRaw: value must be a non-negative integer, got "${input}"`);
  }
  return n;
}

/**
 * formatINR – formats integer paise as "₹X" with Indian digit grouping.
 *
 * Indian grouping: the rightmost group has 3 digits; every group to the left
 * has 2 digits.
 *
 * Examples:
 *   13032900  → "₹1,30,329"   (1,30,329 rupees)
 *   100       → "₹1"          (1 rupee)
 *   50        → "₹0"          (0 rupees – sub-rupee amounts are truncated for display)
 *   0         → "₹0"
 * Pure function: no I/O.
 */
export function formatINR(paise: number): string {
  if (!Number.isInteger(paise) || paise < 0) {
    throw new RangeError(`formatINR: expected a non-negative integer paise, got ${paise}`);
  }

  const rupees = Math.floor(paise / 100);
  const str = rupees.toString();

  if (str.length <= 3) {
    return `₹${str}`;
  }

  // Split: last 3 digits, then groups of 2 from the right
  const last3 = str.slice(-3);
  let remainder = str.slice(0, -3);
  const groups: string[] = [];

  while (remainder.length > 2) {
    groups.unshift(remainder.slice(-2));
    remainder = remainder.slice(0, -2);
  }
  groups.unshift(remainder);

  return `₹${groups.join(',')},${last3}`;
}

// ── Parsing amounts typed by a person ────────────────────────────────────────

export type AmountParse = { ok: true; paise: number } | { ok: false; message: string };

/** Largest amount accepted: ₹100 crore, in paise. Keeps every value a safe integer. */
export const MAX_AMOUNT_PAISE = 10_000_000_000_000;

const HELP = 'Try 145000, 1,45,000, 1.5 lakh or 150k.';
const FOREIGN =
  /[¥$€£]|\b(?:usd|jpy|eur|gbp|aud|sgd|yen|dollars?|euros?|pounds?)\b/i;

/** Units, in paise per 1.0 of the unit. */
const UNIT_PAISE: Record<string, bigint> = {
  '': 100n,
  k: 100_000n,
  thousand: 100_000n,
  l: 10_000_000n,
  lac: 10_000_000n,
  lacs: 10_000_000n,
  lakh: 10_000_000n,
  lakhs: 10_000_000n,
  cr: 1_000_000_000n,
  crore: 1_000_000_000n,
  crores: 1_000_000_000n,
};

/**
 * parseAmount – reads an amount a traveller typed or an agency wrote, as rupees.
 *
 * Accepts "150000", "1,50,000", "150,000", "1.5 lakh", "1.5L", "150k",
 * "₹1,50,000/-", "Rs. 150000", "INR 150000" and decimals to the paisa ("1500.50").
 * Never converts currencies and never guesses: a negative amount, a ¥ $ € £ amount
 * and anything unreadable all return a message. A typed "0" is an explicit zero, the
 * same as before; text with no digit never parses. Integer arithmetic only.
 */
export function parseAmount(raw: string): AmountParse {
  const text = raw.normalize('NFKC').trim();
  if (text === '') return { ok: false, message: 'Enter an amount, for example 1,45,000.' };
  if (FOREIGN.test(text))
    return { ok: false, message: 'Ghost Fare only takes rupees (₹) and never converts other currencies. Enter the amount in rupees.' };
  if (/^[\s(]*[-−–]/.test(text) || /\bminus\b/i.test(text))
    return { ok: false, message: 'An amount cannot be negative.' };

  const m =
    /^(?:₹|rs\.?|inr)?\s*(\d+(?:,\d+)*)(?:\.(\d+))?\s*(k|thousand|lakhs?|lacs?|l|crores?|cr)?\s*(?:\/-|only)?\s*\.?$/i.exec(text);
  if (!m?.[1]) return { ok: false, message: `I could not read that as a rupee amount. ${HELP}` };

  const intRaw = m[1];
  const frac = m[2] ?? '';
  const unit = (m[3] ?? '').toLowerCase();
  if (intRaw.includes(',')) {
    // Indian (1,50,000) or Western (150,000) grouping only; a unit never follows grouped digits.
    const indian = /^\d{1,2}(?:,\d{2})*,\d{3}$/.test(intRaw);
    const western = /^\d{1,3}(?:,\d{3})+$/.test(intRaw);
    if ((!indian && !western) || unit !== '')
      return { ok: false, message: `I could not read that as a rupee amount. ${HELP}` };
  }
  const digits = BigInt(intRaw.replace(/,/g, '') + frac);
  const scale = 10n ** BigInt(frac.length);
  const numerator = digits * UNIT_PAISE[unit]!;
  if (numerator % scale !== 0n)
    return { ok: false, message: 'An amount can have at most two decimal places (paise).' };
  const paise = numerator / scale;
  if (paise > BigInt(MAX_AMOUNT_PAISE)) return { ok: false, message: 'That amount looks too large. Check it and try again.' };
  return { ok: true, paise: Number(paise) };
}

/**
 * formatINRExact – like formatINR but keeps the paise, so nothing is lost:
 * 15050 → "₹150.50", 13032900 → "₹1,30,329".
 */
export function formatINRExact(paise: number): string {
  if (!Number.isInteger(paise) || paise < 0) {
    throw new RangeError(`formatINRExact: expected a non-negative integer paise, got ${paise}`);
  }
  const whole = formatINR(paise - (paise % 100));
  const rem = paise % 100;
  return rem === 0 ? whole : `${whole}.${String(rem).padStart(2, '0')}`;
}
