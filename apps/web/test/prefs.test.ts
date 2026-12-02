import { describe, expect, it } from 'vitest';
import { PREFS_KEY, loadPrefs, savePrefs, budgetSentence, tripSummary, type Store } from '../src/lib/prefs.js';
import { DEFAULT_PREFERENCES, PREF_LABEL } from '@ghost-fare/engine';

const fake = (initial?: string): Store & { data: Map<string, string> } => {
  const data = new Map<string, string>(initial === undefined ? [] : [[PREFS_KEY, initial]]);
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
};

describe('your trip: persistence', () => {
  it('starts from the defaults', () => {
    expect(loadPrefs(fake())).toEqual(DEFAULT_PREFERENCES);
    expect(loadPrefs(null)).toEqual(DEFAULT_PREFERENCES);
  });

  it('saves and loads', () => {
    const store = fake();
    const p = { solo: true, vegetarian: false, bigSuitcases: true, withFamily: false, budgetPaise: 25000000 };
    expect(savePrefs(p, store)).toBe(true);
    expect(loadPrefs(store)).toEqual(p);
  });

  it('ignores corrupt stored data', () => {
    expect(loadPrefs(fake('{not json'))).toEqual(DEFAULT_PREFERENCES);
    expect(loadPrefs(fake('{"budgetPaise":-1,"solo":1}'))).toEqual(DEFAULT_PREFERENCES);
  });

  it('survives a store that refuses to read or write', () => {
    const broken: Store = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    expect(loadPrefs(broken)).toEqual(DEFAULT_PREFERENCES);
    expect(savePrefs(DEFAULT_PREFERENCES, broken)).toBe(false);
    expect(savePrefs(DEFAULT_PREFERENCES, null)).toBe(false);
  });
});

describe('your trip: budget sentence', () => {
  it('says within, over and waiting in the agreed words', () => {
    expect(budgetSentence({ status: 'within', byPaise: 2700000 })).toEqual({ tone: 'green', text: 'Within budget by ₹27,000' });
    expect(budgetSentence({ status: 'over', byPaise: 1000000 })).toEqual({ tone: 'red', text: 'Over budget by ₹10,000' });
    expect(budgetSentence({ status: 'waiting', unknownCount: 4 })).toEqual({ tone: 'amber', text: 'Budget check waits for 4 unknown costs' });
    expect(budgetSentence({ status: 'waiting', unknownCount: 1 })?.text).toBe('Budget check waits for 1 unknown cost');
    expect(budgetSentence({ status: 'none' })).toBeNull();
  });

  it('summarises the card on one line', () => {
    expect(tripSummary(DEFAULT_PREFERENCES, PREF_LABEL)).toBe('Not set');
    expect(tripSummary({ ...DEFAULT_PREFERENCES, solo: true, budgetPaise: 25000000 }, PREF_LABEL)).toBe('Travelling solo · Budget ₹2,50,000');
  });
});
