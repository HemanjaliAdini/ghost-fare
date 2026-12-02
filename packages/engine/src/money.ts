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
