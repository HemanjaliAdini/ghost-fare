/**
 * component.ts – Component state helpers and de-duplication (R1, R3).
 */

import type {
  ComponentState,
  AmountState,
  IncludedState,
  QuoteComponent,
  Ghost,
} from './types.js';
import { makeGhost } from './ghost.js';

// ── Type guards ───────────────────────────────────────────────────────────────

export function isAmount(s: ComponentState): s is AmountState {
  return s.kind === 'amount';
}

export function isIncluded(s: ComponentState): s is IncludedState {
  return s.kind === 'included';
}

export function isUnknown(s: ComponentState): s is { kind: 'unknown' } {
  return s.kind === 'unknown';
}

/** Returns the paise value of a component state, or null if not a known amount. */
export function componentPaise(s: ComponentState): number | null {
  if (s.kind === 'amount') return s.paise;
  if (s.kind === 'included') return 0;
  return null;
}

// ── Helpers for comparing states ──────────────────────────────────────────────

function statesEqual(a: ComponentState, b: ComponentState): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'amount' && b.kind === 'amount') return a.paise === b.paise;
  return true; // both 'included' or both 'unknown'
}

// ── De-duplication (R3) ───────────────────────────────────────────────────────

/**
 * resolveComponents – de-duplicates a list of QuoteComponents by key.
 *
 * Rules (R3):
 * - Same key, identical states → keep one copy.
 * - Same key, different states → emit a `contradiction` ghost and mark
 *   the component `unknown` until resolved.
 *
 * Returns the resolved component list and any ghosts raised.
 */
export function resolveComponents(incoming: QuoteComponent[]): {
  components: QuoteComponent[];
  ghosts: Ghost[];
} {
  const seen = new Map<string, QuoteComponent>();
  const ghosts: Ghost[] = [];

  for (const comp of incoming) {
    const existing = seen.get(comp.key);

    if (existing === undefined) {
      seen.set(comp.key, comp);
      continue;
    }

    // Key seen before
    if (statesEqual(existing.state, comp.state)) {
      // Identical duplicate – keep the first occurrence, ignore the second (R3.1)
      continue;
    }

    // Different amounts – contradiction (R3.2)
    const ghost = makeGhost({
      category: 'contradiction',
      sourceText: `Component "${comp.key}" appears twice with different values.`,
      reason: `The same component (${comp.label}) has two different stated amounts. The correct figure is unknown until the agency clarifies.`,
      question: `Could you confirm the exact ${comp.label} for this booking?`,
      componentKey: comp.key,
    });
    ghosts.push(ghost);

    // Mark as unknown
    seen.set(comp.key, { key: comp.key, label: comp.label, state: { kind: 'unknown' } });
  }

  return {
    components: Array.from(seen.values()),
    ghosts,
  };
}
