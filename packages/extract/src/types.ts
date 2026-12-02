/**
 * types.ts – shared types for the extract package.
 *
 * These are the data structures that come out of the vision model
 * and flow into the engine for deterministic ghost detection.
 *
 * GhostCategory is defined here independently (matches engine/types.ts exactly)
 * to avoid circular package dependencies.
 */

// ── Ghost category (kept in sync with packages/engine/src/types.ts) ──────────

export type GhostCategory =
  | 'occupancy'
  | 'missing-leg'
  | 'excluded'
  | 'vague-substitute'
  | 'conditional-charge'
  | 'price-volatility'
  | 'tax-treatment'
  | 'refund-risk'
  | 'contradiction';

// ── Extraction result sub-types ───────────────────────────────────────────────

export interface HeaderFacts {
  /** e.g. "2 Adults" */
  travellers: string;
  /** e.g. "1 Double Bed" */
  roomType: string;
  /** e.g. "6 Nights / 7 Days" */
  duration: string;
  /** e.g. ["Hotels", "Sightseeings", "Transfers", "Visa"] */
  inclusions: string[];
  /** e.g. "₹1,36,654 per person" – the headline figure as written */
  headline: string;
}

export interface PricedLine {
  label: string;
  /** Amount exactly as written in the quote, e.g. "2 Adults ₹5,000" */
  amountAsWritten: string;
  sliceIndex: number;
}

export interface ItineraryItem {
  day: number;
  type: 'hotel' | 'activity' | 'transfer' | 'meal' | 'other';
  /** Exact quote text */
  text: string;
  sliceIndex: number;
}

/** The heading of a day in the itinerary, e.g. day 8 "Osaka City Tour". */
export interface DayTitle {
  day: number;
  /** Exact heading text without the "Day N -" prefix */
  title: string;
  sliceIndex: number;
}

export interface Terms {
  exclusions: string[];
  cancellation: string[];
  surcharges: string[];
  /**
   * Standard check-in time stated in terms (e.g. "3 PM", "15:00"), or null if absent.
   * Used to detect contradictions with itinerary check-in times.
   */
  standardCheckInTime: string | null;
  /**
   * Standard check-out time stated in terms (e.g. "10 AM", "10:00"), or null if absent.
   * Used to detect contradictions with itinerary check-out times (e.g. "12:00 noon").
   */
  standardCheckOutTime: string | null;
}

export interface CandidateGhost {
  category: GhostCategory;
  /** Exact quote wording that triggered this ghost */
  sourceText: string;
  sliceIndex: number;
  reason?: string;
}

/** The full structured output of one extraction pass. */
export interface ExtractionResult {
  header: HeaderFacts;
  pricedLines: PricedLine[];
  itinerary: ItineraryItem[];
  /** Day headings, used by the engine to compare a tour's city with its pickup point. Optional for older fixtures. */
  dayTitles?: DayTitle[];
  terms: Terms;
  /**
   * Marketing claims found in the quote (e.g. "Transparent Pricing: No hidden costs").
   * Extracted verbatim. Used by deterministic rule R-NOSHOW to detect contradictions.
   */
  marketingClaims: string[];
  candidateGhosts: CandidateGhost[];
  /** True when results were merged from multiple tile passes. */
  merged: boolean;
}

/** Raw model response before validation/merging. */
export type RawSliceResult = Omit<ExtractionResult, 'merged'>;
