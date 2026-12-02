/**
 * haunt.ts – pure presentation rules for the haunted-ledger UI: which group a
 * ghost belongs to, which colour it glows, what order ghosts are summoned in.
 * No DOM, no money maths (all numbers come from the engine).
 */
import type { GhostCategory } from '@ghost-fare/engine';

export type Tone = 'amber' | 'teal';
export type GroupId = 'costs' | 'conditions' | 'claims';

export interface GroupInfo {
  id: GroupId;
  title: string;
}

export const GROUPS: readonly GroupInfo[] = [
  { id: 'costs', title: 'Costs not priced' },
  { id: 'conditions', title: 'Conditions that can cost you' },
  { id: 'claims', title: 'Claims vs fine print' },
];

const GROUP_OF: Record<GhostCategory, GroupId> = {
  occupancy: 'costs',
  'missing-leg': 'costs',
  excluded: 'costs',
  'tax-treatment': 'costs',
  'conditional-charge': 'conditions',
  'price-volatility': 'conditions',
  'refund-risk': 'conditions',
  'vague-substitute': 'conditions',
  contradiction: 'claims',
};

export const groupOf = (c: GhostCategory): GroupId => GROUP_OF[c];

/** Unpriced costs glow warm amber. Conditions and claims glow spectral teal. */
export const toneOf = (c: GhostCategory): Tone => (GROUP_OF[c] === 'costs' ? 'amber' : 'teal');

interface Claimable {
  category: GhostCategory;
  sourceText: string;
}

/** The marketing claim ("Transparent Pricing / No hidden costs"). */
export const isClaimGhost = (g: Claimable): boolean =>
  g.category === 'contradiction' && /no hidden (costs?|charges?|fees?)|transparent pricing/i.test(g.sourceText);

/** What the claim ghost says. `others` is the number of other ghosts on the quote. */
export function claimSentence(others: number): string {
  if (others <= 0) return 'This quote says no hidden costs. No ghosts disagree.';
  return `This quote says no hidden costs. ${others} ghost${others === 1 ? '' : 's'} disagree${others === 1 ? 's' : ''}.`;
}

/**
 * Order ghosts are summoned in: the marketing claim first, then top of the
 * quote to bottom (by `position`), then any ghost with no position in its
 * original order. Always a permutation of the input.
 */
export function summonOrder<T extends Claimable & { id: string }>(
  ghosts: readonly T[],
  position: (g: T) => number | null,
): T[] {
  const indexed = ghosts.map((g, i) => ({ g, i, p: position(g) }));
  const rank = (x: { g: T; i: number; p: number | null }): number => (isClaimGhost(x.g) ? 0 : x.p === null ? 2 : 1);
  indexed.sort((x, y) => {
    const r = rank(x) - rank(y);
    if (r !== 0) return r;
    if (x.p !== null && y.p !== null && x.p !== y.p) return x.p - y.p;
    return x.i - y.i;
  });
  return indexed.map((x) => x.g);
}

// ── Zero-ghost quotes ─────────────────────────────────────────────────────────

export const NO_GHOSTS_TEXT = 'No ghosts found in this quote';

/** What the header badge shows: a sentence, or the live count of open ghosts. */
export function badgeState(total: number, summoned: number, open: number): { text: string } | { open: number } {
  if (total === 0) return { text: NO_GHOSTS_TEXT };
  if (summoned === 0) return { text: 'Summoning ghosts…' };
  if (open === 0 && summoned === total) return { text: 'No open ghosts' };
  return { open };
}

/** Why the total is pending. With no ghosts, the reason is a part the quote does not state. */
export function pendingNote(ghostCount: number, unknownParts: number): string {
  if (ghostCount === 0) {
    return `${unknownParts} part${unknownParts === 1 ? '' : 's'} of the price ${unknownParts === 1 ? 'is' : 'are'} not stated in the quote. An unknown cost is never counted as zero.`;
  }
  return `${unknownParts} ghost${unknownParts === 1 ? ' stands' : 's stand'} between you and it. An unknown cost is never counted as zero.`;
}

// ── In-world lines (R12) ──────────────────────────────────────────────────────

/** Short lines for loading and empty states. Labels, totals and buttons keep their plain wording. */
export const WORLD_LINES = {
  scanning: 'Listening for ghosts in the fine print...',
  atPeace: 'The quote is at peace. Every cost is known.',
  noChanges: 'Nothing vanished between these two quotes.',
} as const;
