/**
 * compare.ts – compareOffers: ranks two offers or explains why they cannot
 * be ranked (R5).
 *
 * Rules:
 * R5.1 – both complete + same component set → rank them
 * R5.2 – either pending or component sets differ → not-comparable
 * R5.3 – exactly one unknown component is the only difference → break-even
 */

import type {
  QuoteInput,
  TotalResult,
  CompareResult,
  ComponentKey,
} from './types.js';

function sortedKeys(components: QuoteInput['components']): ComponentKey[] {
  return components.map((c) => c.key).sort();
}

function keySetsEqual(a: ComponentKey[], b: ComponentKey[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/**
 * compareOffers – compares two offers and returns a CompareResult.
 *
 * compare(a, a) always returns { outcome: 'tie' } (P6).
 */
export function compareOffers(
  a: { input: QuoteInput; total: TotalResult },
  b: { input: QuoteInput; total: TotalResult },
): CompareResult {
  // R5.2 – if either side is pending, cannot rank (P5)
  if (a.total.status === 'pending' || b.total.status === 'pending') {
    const missingA =
      a.total.status === 'pending' ? a.total.unknownKeys : [];
    const missingB =
      b.total.status === 'pending' ? b.total.unknownKeys : [];
    return { outcome: 'not-comparable', missingA, missingB };
  }

  // Both complete; check component sets
  const keysA = sortedKeys(a.input.components);
  const keysB = sortedKeys(b.input.components);

  if (!keySetsEqual(keysA, keysB)) {
    // R5.3 – exactly one unknown difference (break-even)
    const setA = new Set(keysA);
    const setB = new Set(keysB);

    const onlyInA = keysA.filter((k) => !setB.has(k));
    const onlyInB = keysB.filter((k) => !setA.has(k));

    if (onlyInA.length === 1 && onlyInB.length === 0) {
      // A has one extra component that B doesn't; that component must be unknown in A
      const extraKey = onlyInA[0];
      if (extraKey !== undefined) {
        const extraComp = a.input.components.find((c) => c.key === extraKey);
        if (extraComp?.state.kind === 'unknown') {
          // break-even: how much must extraKey cost to make A == B?
          const breakEvenPaise = b.total.totalPaise - a.total.totalPaise;
          return {
            outcome: 'break-even',
            unknownKey: extraKey,
            breakEvenPaise,
          };
        }
      }
    } else if (onlyInB.length === 1 && onlyInA.length === 0) {
      const extraKey = onlyInB[0];
      if (extraKey !== undefined) {
        const extraComp = b.input.components.find((c) => c.key === extraKey);
        if (extraComp?.state.kind === 'unknown') {
          const breakEvenPaise = a.total.totalPaise - b.total.totalPaise;
          return {
            outcome: 'break-even',
            unknownKey: extraKey,
            breakEvenPaise,
          };
        }
      }
    }

    // R5.2 – component sets differ and not a clean break-even
    const missingA = onlyInB; // keys B has that A doesn't
    const missingB = onlyInA; // keys A has that B doesn't
    return { outcome: 'not-comparable', missingA, missingB };
  }

  // R5.1 – both complete, same components → rank
  const diff = a.total.totalPaise - b.total.totalPaise;

  if (diff < 0) return { outcome: 'a-cheaper', differencePaise: -diff };
  if (diff > 0) return { outcome: 'b-cheaper', differencePaise: diff };
  return { outcome: 'tie' };
}
