// ── Component state ───────────────────────────────────────────────────────────
// R1.1: every component is exactly one of these three states.

/** A cost with a confirmed integer-paise amount. */
export type AmountState = { kind: 'amount'; paise: number };

/** A cost that is explicitly confirmed as zero / included. */
export type IncludedState = { kind: 'included' };

/** A cost with no confirmed amount. NEVER converted to 0. */
export type UnknownState = { kind: 'unknown' };

export type ComponentState = AmountState | IncludedState | UnknownState;

// ── Quote component ───────────────────────────────────────────────────────────

export type ComponentKey =
  | 'land'
  | 'airfare'
  | 'visa'
  | 'gst'
  | 'tcs'
  | 'transfers'
  | 'tickets';

export interface QuoteComponent {
  key: ComponentKey;
  /** Human-readable label taken from the quote. */
  label: string;
  state: ComponentState;
}

// ── Ghost ─────────────────────────────────────────────────────────────────────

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

export type GhostStatus = 'open' | 'answered' | 'confirmed-included';

export interface Ghost {
  id: string;
  category: GhostCategory;
  /** Exact wording from the quote. */
  sourceText: string;
  /** Plain-language reason this ghost matters. */
  reason: string;
  /** The question that would resolve this ghost. */
  question: string;
  status: GhostStatus;
  /** The component this ghost is associated with, if any. */
  componentKey: ComponentKey | null;
  /** The edge-case rule that raised (or was merged into) this ghost, e.g. "R1.1". Absent on older ghosts. */
  rule?: string;
}

// ── Occupancy ─────────────────────────────────────────────────────────────────

export interface OccupancyInfo {
  /** Number of travellers the quote prices for (e.g. 2 for twin sharing). */
  pricedFor: number;
  /** Actual number of travellers. */
  actualCount: number;
}

// ── Quote input ───────────────────────────────────────────────────────────────

export interface QuoteInput {
  components: QuoteComponent[];
  occupancy: OccupancyInfo;
  /**
   * The headline per-person price as written in the quote (paise).
   * Used to detect tax-treatment ghosts (R4).
   */
  headlinePerPerson?: number | null;
  /**
   * The pre-tax land total as written in the quote (paise).
   * Used to detect tax-treatment ghosts (R4).
   */
  preTaxLandTotal?: number | null;
}

// ── Total result ──────────────────────────────────────────────────────────────

/** All required components have confirmed amounts or are included. */
export interface CompleteTotal {
  status: 'complete';
  totalPaise: number;
  /** TCS amount in paise, extracted separately. null if none in the quote. */
  tcs: number | null;
}

/** At least one required component is unknown. */
export interface PendingTotal {
  status: 'pending';
  unknownKeys: ComponentKey[];
}

export type TotalResult = CompleteTotal | PendingTotal;

// ── Comparison result ─────────────────────────────────────────────────────────

export interface ACheaper {
  outcome: 'a-cheaper';
  differencePaise: number;
}

export interface BCheaper {
  outcome: 'b-cheaper';
  differencePaise: number;
}

export interface Tie {
  outcome: 'tie';
}

/** Exactly one unknown component is the only difference between the two sets. */
export interface BreakEven {
  outcome: 'break-even';
  unknownKey: ComponentKey;
  /** The paise value that would make the two offers equal. */
  breakEvenPaise: number;
}

export interface NotComparable {
  outcome: 'not-comparable';
  missingA: ComponentKey[];
  missingB: ComponentKey[];
}

export type CompareResult =
  | ACheaper
  | BCheaper
  | Tie
  | BreakEven
  | NotComparable;
