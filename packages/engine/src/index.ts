/**
 * @ghost-fare/engine – public API
 *
 * Pure pricing engine: component states, ghost model, quote totals,
 * and offer comparison. No I/O, no network.
 */

export type {
  ComponentState,
  AmountState,
  IncludedState,
  UnknownState,
  ComponentKey,
  QuoteComponent,
  GhostCategory,
  GhostStatus,
  Ghost,
  OccupancyInfo,
  QuoteInput,
  TotalResult,
  CompleteTotal,
  PendingTotal,
  CompareResult,
  ACheaper,
  BCheaper,
  Tie,
  BreakEven,
  NotComparable,
} from './types.js';

export { isAmount, isIncluded, isUnknown, componentPaise, resolveComponents } from './component.js';

export { makeGhost, resolveGhost, resetGhostCounter } from './ghost.js';

export { parsePaise, parsePaiseRaw, formatINR, parseAmount, formatINRExact, MAX_AMOUNT_PAISE } from './money.js';
export type { AmountParse } from './money.js';

export { parseHeadline, basisOf, currencyOf } from './headline.js';
export type { Headline, HeadlineBasis, Currency } from './headline.js';

export { parseOccupancy } from './occupancy.js';
export type { Occupancy, SharingKind } from './occupancy.js';

export { scrubPersonal, hasPersonalData } from './privacy.js';

export {
  EDGE_RULES,
  applyEdgeRules,
  PEAK_DATES_SENTENCE,
  ruleMealsBeyondBreakfast,
  ruleAttractionTickets,
  ruleLuggageOnBulletTrain,
  ruleBacktracking,
  ruleAccommodationTax,
  ruleTravelInsurance,
  ruleVisaProcess,
  ruleCashAndCard,
  rulePeakDates,
  ruleShoppingStops,
  ruleDisruptionRefund,
} from './edge-rules.js';

export { buildTotal, applyConfirmedSoloRate } from './quote.js';

export { compareOffers } from './compare.js';

export {
  applyRules,
  ruleOccupancy,
  ruleFlights,
  ruleNoHiddenCosts,
  ruleVisa,
  ruleTaxTreatment,
  ruleCityMismatch,
  cityFromTitle,
  pickupPlace,
} from './rules.js';
export type { ExtractionResultShape } from './rules.js';

export { diffQuotes, parseHeadlinePaise, isTermsSentence } from './diff.js';
export type { ChangeKind, DiffItem, QuoteDiff } from './diff.js';

export {
  CATEGORY_LABEL,
  componentLabel,
  componentFor,
  buildGhosts,
  buildComponents,
  newSession,
  answerGhost,
  answerComponent,
  computeTotal,
  parseRupees,
  openGhosts,
  buildAskMessage,
} from './session.js';
export type { CandidateGhostIn, Extraction, UiGhost, GhostSource, Session, Answer } from './session.js';

export { mergeGhosts, mergeKey, sourcesOf } from './merge.js';

export { buildSeance, shortName, describeItem, isCheckoutDay, headlineFor } from './seance.js';
export type { QuoteIn, Mark, TimelineEntry, TimelineDay, Summary, Seance } from './seance.js';


export { componentShortLabel } from './session.js';

export {
  PREF_KEYS,
  PREF_LABEL,
  DEFAULT_PREFERENCES,
  normalisePreferences,
  parseBudget,
  matchedPreferences,
  rankGhosts,
  budgetCheck,
} from './preferences.js';
export type { PrefKey, TripPreferences, BudgetCheck } from './preferences.js';
