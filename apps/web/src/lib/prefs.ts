/**
 * prefs.ts – "Your trip" in the browser: saving to localStorage and the words for the budget line.
 * The maths (ranking, budget difference) is in the engine; nothing here computes money.
 */
import { DEFAULT_PREFERENCES, normalisePreferences, formatINR } from '@ghost-fare/engine';
import type { BudgetCheck, TripPreferences } from '@ghost-fare/engine';

export const PREFS_KEY = 'ghost-fare:your-trip:v1';

/** The part of localStorage we use, so tests can pass a fake. */
export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** localStorage, or null where it is blocked (private mode, sandboxed frames, server-side tests). */
export function defaultStore(): Store | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadPrefs(store: Store | null = defaultStore()): TripPreferences {
  if (!store) return { ...DEFAULT_PREFERENCES };
  try {
    const raw = store.getItem(PREFS_KEY);
    return raw === null ? { ...DEFAULT_PREFERENCES } : normalisePreferences(JSON.parse(raw) as unknown);
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

/** Returns false when the browser refused the write (quota, private mode). The page keeps working. */
export function savePrefs(prefs: TripPreferences, store: Store | null = defaultStore()): boolean {
  if (!store) return false;
  try {
    store.setItem(PREFS_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

export type BudgetTone = 'green' | 'red' | 'amber';

/** The sentence under the true total, or null when no budget is set. */
export function budgetSentence(check: BudgetCheck): { tone: BudgetTone; text: string } | null {
  switch (check.status) {
    case 'none':
      return null;
    case 'waiting':
      return {
        tone: 'amber',
        text: `Budget check waits for ${check.unknownCount} unknown cost${check.unknownCount === 1 ? '' : 's'}`,
      };
    case 'within':
      return { tone: 'green', text: `Within budget by ${formatINR(check.byPaise)}` };
    case 'over':
      return { tone: 'red', text: `Over budget by ${formatINR(check.byPaise)}` };
  }
}

/** One line for the collapsed "Your trip" card. */
export function tripSummary(prefs: TripPreferences, labels: Record<string, string>): string {
  const on = (['solo', 'vegetarian', 'bigSuitcases', 'withFamily'] as const).filter((k) => prefs[k]).map((k) => labels[k] ?? k);
  const parts = [...on];
  if (prefs.budgetPaise !== null) parts.push(`Budget ${formatINR(prefs.budgetPaise)}`);
  return parts.length === 0 ? 'Not set' : parts.join(' · ');
}
