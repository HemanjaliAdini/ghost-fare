/**
 * diff.ts – Quote Séance: compare two extracted quotes by day and item.
 *
 * Aligns two extraction results by day and item text, then reports:
 *   removed – in A but not in B
 *   added   – in B but not in A
 *   moved   – in both but on different days
 *   changed – matched day but text differs
 *
 * The golden case: Day 4 "Shinkansen pickup (Hotel → Station) | Private"
 * is REMOVED in 6N-1 vs 6N.
 */

import { parseHeadline } from './headline.js';

// ── Types ─────────────────────────────────────────────────────────────────────

export type ChangeKind = 'removed' | 'added' | 'moved' | 'changed';

export interface DiffItem {
  kind: ChangeKind;
  day: number;
  text: string;
  /** Set when kind === 'moved': the original day in the source quote. */
  fromDay?: number;
  /** Set when kind === 'changed': the new text in the other quote. */
  newText?: string;
}

export interface QuoteDiff {
  items: DiffItem[];
  /** Headline paise difference (a.headlinePaise - b.headlinePaise), or null if either is unknown. */
  totalDifferencePaise: number | null;
}

// ── Minimal shapes to avoid circular dep with packages/extract ───────────────

interface ItineraryItemShape {
  day: number;
  type: string;
  text: string;
}

interface DiffInputShape {
  itinerary: ItineraryItemShape[];
  /** Optional headline figure in paise for price diff reporting. */
  headlinePaise?: number | null;
}

// ── Terms/conditions sentence filter ─────────────────────────────────────────

/**
 * Returns true when the item text looks like a terms/conditions sentence
 * rather than an itinerary action (transfer, hotel, meal, activity, note).
 *
 * Heuristics:
 *   - Starts with legalese phrases ("Final confirmation", "subject to availability")
 *   - Is a passive-voice policy sentence ("shall be provided", "will be provided")
 *   - Contains booking/policy keywords in an otherwise long prose sentence
 */
export function isTermsSentence(text: string): boolean {
  const t = text.trim();
  if (t.length < 40) return false; // short items are never legalese
  const lower = t.toLowerCase();
  // Policy / conditional language
  if (/\bsubject to (the |)availability\b/.test(lower)) return true;
  if (/\bshall be provided\b/.test(lower)) return true;
  if (/\bfinal confirmation\b/.test(lower)) return true;
  if (/\belse similar category\b/.test(lower)) return true;
  if (/\barrival\s*\/\s*departure transfers.*sightseeing.*schedule\b/.test(lower)) return true;
  return false;
}

// ── Text normalisation ────────────────────────────────────────────────────────

/**
 * Normalise whitespace and punctuation so cosmetic differences don't
 * count as textual changes.
 *
 * Rules:
 *   - Collapse any runs of whitespace to a single space.
 *   - Remove spaces around slashes ("Alphard/ Noah" → "Alphard/Noah").
 *   - Normalise Unicode dashes (–, —) to ASCII hyphen (-).
 */
function normaliseText(text: string): string {
  return text
    .replace(/\s*\/\s*/g, '/')      // spaces around slashes
    .replace(/[–—]/g, '-')           // em/en dashes → ASCII hyphen
    .replace(/\s+/g, ' ')            // runs of whitespace → single space
    .trim()
    .toLowerCase();
}

// ── Text similarity ───────────────────────────────────────────────────────────

function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  const curr = new Array<number>(b.length + 1);
  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        (curr[j - 1] ?? j) + 1,
        (prev[j] ?? i) + 1,
        (prev[j - 1] ?? i + j) + cost,
      );
    }
    prev.splice(0, prev.length, ...curr);
  }
  return prev[b.length] ?? 0;
}

function similarity(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 1;
  return 1 - levenshtein(normaliseText(a), normaliseText(b)) / maxLen;
}

/** Threshold above which two texts are considered "the same item". */
const MATCH_THRESHOLD = 0.6;

/** Threshold for pairing identical or near-identical items on the same day (phase 1). */
const SAME_DAY_THRESHOLD = 0.9;

// ── Direction extraction ──────────────────────────────────────────────────────

/**
 * Extract the ordered [from, to] endpoints of an arrow expression in text.
 * Recognises Unicode arrows (→ ➔ ➜ ➝), ASCII arrows (-> =>), and
 * the word "to" used as a direction separator in transfer descriptions.
 *
 * Returns null when no directional arrow is found.
 *
 * Examples:
 *   "Hotel → Station"      → ["hotel", "station"]
 *   "Station → Hotel"      → ["station", "hotel"]
 *   "Airport -> Hotel"     → ["airport", "hotel"]
 */
function extractDirection(text: string): [string, string] | null {
  // Unicode / ASCII arrow pattern
  const arrowMatch = /([^→➔➜➝>(\[|]+?)\s*(?:→|➔|➜|➝|->|=>)\s*([^|)\]]+)/u.exec(text);
  if (arrowMatch?.[1] && arrowMatch[2]) {
    return [arrowMatch[1].trim().toLowerCase(), arrowMatch[2].trim().toLowerCase()];
  }
  return null;
}

/**
 * Direction-aware similarity score.
 *
 * Hard identity constraint: when BOTH texts contain directional arrows,
 * the from/to endpoints must match exactly (same direction, same locations).
 * Any directional mismatch — reversal OR different endpoints — returns 0,
 * preventing wrong cross-type pairings (e.g. Hotel→Station ≠ Hotel→Airport).
 *
 * When only one or neither text has an arrow, falls back to plain text similarity.
 */
function directionAwareSimilarity(a: string, b: string): number {
  const dirA = extractDirection(a);
  const dirB = extractDirection(b);

  if (dirA && dirB) {
    // Both have arrows: endpoints must match exactly (hard identity constraint)
    if (dirA[0] !== dirB[0] || dirA[1] !== dirB[1]) return 0;
  }

  return similarity(a, b);
}

// ── Alignment algorithm ───────────────────────────────────────────────────────

interface MatchedItem {
  aItem: ItineraryItemShape;
  bItem: ItineraryItemShape;
  score: number;
}

/**
 * Find the globally best matching between A items and B items.
 *
 * Uses a greedy-by-score approach: collect all (aIdx, bIdx, score) pairs above
 * threshold, sort by score descending, then assign pairs without reuse.
 * This avoids the greedy-in-order bug where a low-scoring A item steals a
 * high-scoring B item from a later A item.
 */
function alignItems(
  aItems: ItineraryItemShape[],
  bItems: ItineraryItemShape[],
): {
  matched: MatchedItem[];
  unmatchedA: ItineraryItemShape[];
  unmatchedB: ItineraryItemShape[];
} {
  const usedA = new Set<number>();
  const usedB = new Set<number>();
  const matched: MatchedItem[] = [];

  /**
   * Pair items by descending score. Phase 1 only considers same-day pairs
   * that are identical or near-identical; phase 2 considers every remaining
   * pair above MATCH_THRESHOLD (this is where moves are found).
   */
  const runPhase = (sameDayOnly: boolean, threshold: number): void => {
    const candidates: Array<{ ai: number; bi: number; score: number }> = [];
    for (let ai = 0; ai < aItems.length; ai++) {
      if (usedA.has(ai)) continue;
      for (let bi = 0; bi < bItems.length; bi++) {
        if (usedB.has(bi)) continue;
        const aItem = aItems[ai];
        const bItem = bItems[bi];
        if (!aItem || !bItem) continue;
        if (sameDayOnly && aItem.day !== bItem.day) continue;
        const score = directionAwareSimilarity(aItem.text, bItem.text);
        if (score >= threshold) candidates.push({ ai, bi, score });
      }
    }
    candidates.sort((x, y) => y.score - x.score);
    for (const { ai, bi, score } of candidates) {
      if (usedA.has(ai) || usedB.has(bi)) continue;
      const aItem = aItems[ai];
      const bItem = bItems[bi];
      if (!aItem || !bItem) continue;
      matched.push({ aItem, bItem, score });
      usedA.add(ai);
      usedB.add(bi);
    }
  };

  runPhase(true, SAME_DAY_THRESHOLD);
  runPhase(false, MATCH_THRESHOLD);

  const unmatchedA = aItems.filter((_item, i) => !usedA.has(i));
  const unmatchedB = bItems.filter((_item, i) => !usedB.has(i));

  return { matched, unmatchedA, unmatchedB };
}

// ── Main diff function ────────────────────────────────────────────────────────

/**
 * diffQuotes – align two extracted quotes and report what changed.
 *
 * Automatically filters out terms/conditions sentences from both itineraries
 * before diffing, so only actionable itinerary items appear in the result.
 *
 * @param a - the "dearer" or "first" version
 * @param b - the "cheaper" or "second" version
 */
export function diffQuotes(a: DiffInputShape, b: DiffInputShape): QuoteDiff {
  // Filter terms/conditions sentences before aligning
  const aItinerary = a.itinerary.filter((item) => !isTermsSentence(item.text));
  const bItinerary = b.itinerary.filter((item) => !isTermsSentence(item.text));

  const { matched, unmatchedA, unmatchedB } = alignItems(aItinerary, bItinerary);

  const items: DiffItem[] = [];

  // Matched pairs: check if moved or changed
  for (const { aItem, bItem } of matched) {
    const sameDayExact = aItem.day === bItem.day;
    const textIdentical = normaliseText(aItem.text) === normaliseText(bItem.text);

    if (!sameDayExact && textIdentical) {
      items.push({ kind: 'moved', day: bItem.day, text: aItem.text, fromDay: aItem.day });
    } else if (!sameDayExact && !textIdentical) {
      // Both day and text changed: report as moved with new text
      items.push({ kind: 'moved', day: bItem.day, text: bItem.text, fromDay: aItem.day, newText: bItem.text });
    } else if (sameDayExact && !textIdentical) {
      items.push({ kind: 'changed', day: aItem.day, text: aItem.text, newText: bItem.text });
    }
    // sameDayExact && textIdentical → no change, omit
  }

  // Items in A with no match in B → removed
  for (const item of unmatchedA) {
    items.push({ kind: 'removed', day: item.day, text: item.text });
  }

  // Items in B with no match in A → added
  for (const item of unmatchedB) {
    items.push({ kind: 'added', day: item.day, text: item.text });
  }

  // Sort by day for readability
  items.sort((x, y) => x.day - y.day);

  // Price difference
  let totalDifferencePaise: number | null = null;
  if (a.headlinePaise != null && b.headlinePaise != null) {
    totalDifferencePaise = a.headlinePaise - b.headlinePaise;
  }

  return { items, totalDifferencePaise };
}

/**
 * parseHeadlinePaise – extract INR paise from a headline string like
 * "₹1,36,654 /person", "Rs 1,30,329 per person" or "INR 1.3 lakh pp".
 * Returns null if not parseable or not in rupees. See headline.ts for the basis.
 */
export function parseHeadlinePaise(headline: string): number | null {
  const h = parseHeadline(headline);
  return h !== null && h.currency === 'INR' ? h.paise : null;
}
