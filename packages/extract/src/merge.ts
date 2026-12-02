/**
 * merge.ts – De-duplicate items found in overlapping tile results.
 *
 * When a tall page is sliced into tiles with ≥100 px overlap, the same
 * text may appear in adjacent tiles. This module merges them by:
 * - Text similarity: normalised edit distance < 0.15 → same item
 * - Day + type key: exact match → same itinerary item
 * - Amount disagreement → raise a contradiction ghost
 */

import type { ExtractionResult, RawSliceResult, CandidateGhost, PricedLine, ItineraryItem, DayTitle } from './types.js';

// ── Edit distance (Levenshtein) ──────────────────────────────────────────────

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

function normalisedDistance(a: string, b: string): number {
  const maxLen = Math.max(a.length, b.length);
  if (maxLen === 0) return 0;
  return levenshtein(a.toLowerCase(), b.toLowerCase()) / maxLen;
}

const SIMILARITY_THRESHOLD = 0.15;

function isSimilar(a: string, b: string): boolean {
  return normalisedDistance(a, b) < SIMILARITY_THRESHOLD;
}

// ── Priced-line merge ─────────────────────────────────────────────────────────

function mergePricedLines(allLines: PricedLine[]): {
  lines: PricedLine[];
  ghosts: CandidateGhost[];
} {
  const seen = new Map<string, PricedLine>();
  const ghosts: CandidateGhost[] = [];

  for (const line of allLines) {
    // Look for an existing line with similar label
    let matched = false;
    for (const [key, existing] of seen) {
      if (isSimilar(line.label, key)) {
        // Same label – check amount
        if (line.amountAsWritten !== existing.amountAsWritten) {
          // Amount disagreement → contradiction ghost
          ghosts.push({
            category: 'contradiction',
            sourceText: `${existing.label}: "${existing.amountAsWritten}" vs "${line.amountAsWritten}"`,
            sliceIndex: line.sliceIndex,
            reason: `The same priced item appears with two different amounts in the quote. The correct figure is unknown until the agency clarifies.`,
          });
          // Keep the first occurrence; mark as contradiction by leaving it
        }
        matched = true;
        break;
      }
    }
    if (!matched) {
      seen.set(line.label, line);
    }
  }

  return { lines: Array.from(seen.values()), ghosts };
}

// ── Itinerary merge ───────────────────────────────────────────────────────────

function mergeItinerary(allItems: ItineraryItem[]): ItineraryItem[] {
  // De-duplicate by day+type key (exact match) or by text similarity
  const result: ItineraryItem[] = [];

  for (const item of allItems) {
    const duplicate = result.find(
      (existing) =>
        existing.day === item.day &&
        existing.type === item.type &&
        isSimilar(existing.text, item.text),
    );
    if (!duplicate) {
      result.push(item);
    }
    // If duplicate found, keep the first occurrence (lower sliceIndex)
  }

  return result;
}

// ── Ghost de-duplication ──────────────────────────────────────────────────────

function deduplicateGhosts(allGhosts: CandidateGhost[]): CandidateGhost[] {
  const result: CandidateGhost[] = [];
  for (const ghost of allGhosts) {
    const duplicate = result.find(
      (existing) =>
        existing.category === ghost.category &&
        isSimilar(existing.sourceText, ghost.sourceText),
    );
    if (!duplicate) {
      result.push(ghost);
    }
  }
  return result;
}

// ── Headline currency guard ───────────────────────────────────────────────────

const INR_MARKER = /₹|\bRs\b\.?|\bINR\b/i;
const FOREIGN_MARKER = /[¥$€£]|\b(JPY|USD|EUR|GBP|SGD|AED|yen)\b/i;

/**
 * isInrHeadline – true only when the text has digits, an INR marker (₹, Rs,
 * INR) and no foreign-currency marker. Nothing is converted or guessed.
 */
export function isInrHeadline(text: string): boolean {
  return /\d/.test(text) && INR_MARKER.test(text) && !FOREIGN_MARKER.test(text);
}

// ── Main merge function ───────────────────────────────────────────────────────

/**
 * mergeSliceResults – combine multiple per-tile extraction results into one
 * de-duplicated ExtractionResult.
 *
 * Rules:
 * - header: take from the earliest tile whose headline is an INR amount;
 *   otherwise the headline is '' (unknown). Foreign-currency headlines are never accepted.
 * - pricedLines: de-dup by label similarity; contradiction ghost on amount mismatch
 * - itinerary: de-dup by day+type+text similarity
 * - terms: concatenate and de-dup strings
 * - candidateGhosts: de-dup by category+sourceText similarity
 */
export function mergeSliceResults(results: RawSliceResult[]): ExtractionResult {
  if (results.length === 0) {
    throw new Error('mergeSliceResults: at least one result required');
  }

  // Header: take it from the earliest tile whose headline is an INR amount.
  // If no tile has one, keep the first tile's header with an unknown (empty) headline.
  const headerTile = results.find((r) => isInrHeadline(r.header.headline));
  const firstOf = (pick: (h: RawSliceResult['header']) => string): string =>
    (headerTile ? [headerTile, ...results] : results).map((r) => pick(r.header).trim()).find((v) => v !== '') ?? '';
  const header = {
    travellers: firstOf((h) => h.travellers),
    roomType: firstOf((h) => h.roomType),
    duration: firstOf((h) => h.duration),
    inclusions: (headerTile ?? results.find((r) => r.header.inclusions.length > 0) ?? results[0]!).header.inclusions,
    headline: headerTile ? headerTile.header.headline.trim() : '',
  };

  // Collect all priced lines from all slices
  const allPricedLines = results.flatMap((r) => r.pricedLines);
  const { lines: pricedLines, ghosts: contradictionGhosts } = mergePricedLines(allPricedLines);

  // Collect and merge itinerary
  const allItinerary = results.flatMap((r) => r.itinerary);
  const itinerary = mergeItinerary(allItinerary);

  // Day headings: first heading seen for each day
  const dayTitles: DayTitle[] = [];
  for (const t of results.flatMap((r) => r.dayTitles ?? [])) {
    if (!dayTitles.some((d) => d.day === t.day)) dayTitles.push(t);
  }

  // Merge terms: concatenate unique strings
  const exclusions = [...new Set(results.flatMap((r) => r.terms.exclusions))];
  const cancellation = [...new Set(results.flatMap((r) => r.terms.cancellation))];
  const surcharges = [...new Set(results.flatMap((r) => r.terms.surcharges))];

  // Pick first non-empty value for structured time fields
  const standardCheckInTime =
    results.map((r) => r.terms.standardCheckInTime).find((t) => t != null && t !== '') ?? null;
  const standardCheckOutTime =
    results.map((r) => r.terms.standardCheckOutTime).find((t) => t != null && t !== '') ?? null;

  // Merge marketing claims (de-duplicate exact strings)
  const marketingClaims = [
    ...new Set(results.flatMap((r) => r.marketingClaims ?? [])),
  ];

  // Merge candidate ghosts
  const allGhosts = [...results.flatMap((r) => r.candidateGhosts), ...contradictionGhosts];
  const candidateGhosts = deduplicateGhosts(allGhosts);

  return {
    header,
    pricedLines,
    itinerary,
    dayTitles,
    terms: { exclusions, cancellation, surcharges, standardCheckInTime, standardCheckOutTime },
    marketingClaims,
    candidateGhosts,
    merged: results.length > 1,
  };
}
