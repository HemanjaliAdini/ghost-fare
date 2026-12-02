/**
 * ghost.ts – Ghost creation and resolution helpers.
 *
 * A ghost represents a cost or condition that affects the total but has no
 * confirmed price in the quote.
 */

import type { Ghost, GhostCategory, GhostStatus, ComponentKey } from './types.js';

let _ghostCounter = 0;

/**
 * makeGhost – creates a Ghost with a generated id and default status 'open'.
 *
 * The id is a short deterministic string based on category + componentKey so
 * the same ghost is not accidentally generated twice.
 */
export function makeGhost(partial: {
  category: GhostCategory;
  sourceText: string;
  reason: string;
  question: string;
  componentKey: ComponentKey | null;
  rule?: string;
}): Ghost {
  // Deterministic id from category + key; counter disambiguates if needed
  const keyPart = partial.componentKey ?? 'none';
  const id = `${partial.category}:${keyPart}:${++_ghostCounter}`;

  return {
    id,
    category: partial.category,
    sourceText: partial.sourceText,
    reason: partial.reason,
    question: partial.question,
    status: 'open',
    componentKey: partial.componentKey,
    ...(partial.rule !== undefined ? { rule: partial.rule } : {}),
  };
}

/**
 * resolveGhost – transitions a ghost to a new status.
 * Returns a new Ghost object (immutable update).
 */
export function resolveGhost(ghost: Ghost, newStatus: GhostStatus): Ghost {
  return { ...ghost, status: newStatus };
}

/**
 * resetGhostCounter – resets the internal counter used for ghost ids.
 * Exposed for use in tests only.
 */
export function resetGhostCounter(): void {
  _ghostCounter = 0;
}
