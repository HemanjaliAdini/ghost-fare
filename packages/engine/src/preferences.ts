/**
 * preferences.ts – "Your trip": what matters to this traveller, and an optional budget.
 *
 * Personalisation only. Nothing here creates, hides or changes a price:
 *   - preferences re-rank the ghost queue (ghosts that matter come first, none is removed);
 *   - the budget check compares the engine's own total with the budget the traveller typed.
 * Money stays integer paise. A pending total never produces a number (pricing rule 1).
 */
import { parseAmount, MAX_AMOUNT_PAISE } from './money.js';
import { sourcesOf } from './merge.js';
import type { UiGhost } from './session.js';
import type { TotalResult } from './types.js';

export type PrefKey = 'solo' | 'vegetarian' | 'bigSuitcases' | 'withFamily';

export interface TripPreferences {
  solo: boolean;
  vegetarian: boolean;
  bigSuitcases: boolean;
  withFamily: boolean;
  /** Budget in paise, or null when not set. */
  budgetPaise: number | null;
}

export const PREF_KEYS: readonly PrefKey[] = ['solo', 'vegetarian', 'bigSuitcases', 'withFamily'];

export const PREF_LABEL: Record<PrefKey, string> = {
  solo: 'Travelling solo',
  vegetarian: 'Vegetarian',
  bigSuitcases: 'Big suitcases',
  withFamily: 'With parents or kids',
};

export const DEFAULT_PREFERENCES: TripPreferences = {
  solo: false,
  vegetarian: false,
  bigSuitcases: false,
  withFamily: false,
  budgetPaise: null,
};

/** Largest budget accepted: the largest amount the engine accepts anywhere. */
const MAX_BUDGET_PAISE = MAX_AMOUNT_PAISE;

/** Read preferences from untrusted JSON (localStorage). Anything unexpected falls back to the default. */
export function normalisePreferences(raw: unknown): TripPreferences {
  if (typeof raw !== 'object' || raw === null) return { ...DEFAULT_PREFERENCES };
  const r = raw as Record<string, unknown>;
  const b = r['budgetPaise'];
  return {
    solo: r['solo'] === true,
    vegetarian: r['vegetarian'] === true,
    bigSuitcases: r['bigSuitcases'] === true,
    withFamily: r['withFamily'] === true,
    budgetPaise:
      typeof b === 'number' && Number.isSafeInteger(b) && b > 0 && b <= MAX_BUDGET_PAISE ? b : null,
  };
}

/** Parse the budget field. Empty clears it. Zero and negative amounts are refused. */
export function parseBudget(raw: string): { ok: true; paise: number | null } | { ok: false; message: string } {
  if (raw.trim() === '') return { ok: true, paise: null };
  const a = parseAmount(raw);
  if (!a.ok) return { ok: false, message: a.message };
  if (a.paise <= 0) return { ok: false, message: 'Enter a budget above zero, or leave it empty.' };
  if (a.paise > MAX_BUDGET_PAISE) return { ok: false, message: 'That budget is larger than Ghost Fare can handle.' };
  return { ok: true, paise: a.paise };
}

// ── Which ghosts matter for which preference ──────────────────────────────────

const MEALS = /\b(?:meals?|breakfast|lunch|dinner|halal|vegetarian|vegan|jain)\b/i;
const LUGGAGE = /\b(?:luggage|suitcases?|baggage|shinkansen|bullet\s*train)\b/i;

/** Rules: R1.1 meals, R1.2 attraction tickets, R1.3 luggage on the bullet train, R1.6 travel insurance. */
function matches(g: UiGhost, key: PrefKey): boolean {
  const texts = sourcesOf(g).map((s) => s.text);
  switch (key) {
    case 'solo':
      // The price is for people sharing a room: a solo price is not stated.
      return g.category === 'occupancy' || g.componentKey === 'land';
    case 'vegetarian':
      return g.rule === 'R1.1' || (g.category === 'excluded' && texts.some((t) => MEALS.test(t)));
    case 'bigSuitcases':
      return g.rule === 'R1.3' || (g.category === 'missing-leg' && texts.some((t) => LUGGAGE.test(t)));
    case 'withFamily':
      // Child and senior prices, room make-up, entry tickets and cover for older travellers.
      return g.category === 'occupancy' || g.rule === 'R1.2' || g.rule === 'R1.6';
  }
}

/** The switched-on preferences this ghost matters for, in the order of PREF_KEYS. */
export function matchedPreferences(g: UiGhost, prefs: TripPreferences): PrefKey[] {
  return PREF_KEYS.filter((k) => prefs[k] && matches(g, k));
}

/**
 * Relevant ghosts first (most matched preferences first), everything else after, each
 * block in its original order. Always a permutation of the input: nothing is hidden.
 */
export function rankGhosts<T extends UiGhost>(ghosts: readonly T[], prefs: TripPreferences): T[] {
  return ghosts
    .map((g, i) => ({ g, i, n: matchedPreferences(g, prefs).length }))
    .sort((a, b) => b.n - a.n || a.i - b.i)
    .map((x) => x.g);
}

// ── Budget ────────────────────────────────────────────────────────────────────

export type BudgetCheck =
  | { status: 'none' }
  | { status: 'waiting'; unknownCount: number }
  | { status: 'within'; byPaise: number }
  | { status: 'over'; byPaise: number };

/** Compare the true total with the budget. A pending total never gives a number. */
export function budgetCheck(total: TotalResult, budgetPaise: number | null): BudgetCheck {
  if (budgetPaise === null) return { status: 'none' };
  if (total.status === 'pending') return { status: 'waiting', unknownCount: total.unknownKeys.length };
  const diff = budgetPaise - total.totalPaise;
  return diff >= 0 ? { status: 'within', byPaise: diff } : { status: 'over', byPaise: -diff };
}
