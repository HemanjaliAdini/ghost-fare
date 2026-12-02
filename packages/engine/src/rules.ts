/**
 * rules.ts – Deterministic ghost rules for Ghost Scan (no AI).
 *
 * Each rule is a pure function: (result: ExtractionResult) => Ghost[]
 * Rules are composable; they never call the network or read files.
 *
 * Rules:
 *   R-TAX      Headline × occupancy ≠ sum of priced lines (within ₹1)
 *   R-VISA     Visa line present but no itemised breakdown
 *   R-FLIGHTS  No airfare in inclusions and no airfare priced line
 *   R-NOSHOW   "No hidden costs" / "Transparent Pricing" + non-empty exclusions list
 *   R-OCCUPANCY  Traveller count > 1 or room type implies sharing; child or infant pricing
 *   R1.1 to R1.11  Real-traveller rules, see edge-rules.ts
 */

import type { Ghost, GhostCategory } from './types.js';
import { makeGhost } from './ghost.js';
import { parseOccupancy } from './occupancy.js';
import { applyEdgeRules } from './edge-rules.js';

// ── Shared type import (avoid circular deps) ─────────────────────────────────
// We import just the shape we need; the actual ExtractionResult lives in
// packages/extract, but rules.ts must work without that package installed
// (packages/engine is standalone). We use a structural type here.

export interface ExtractionResultShape {
  header: {
    travellers: string;
    roomType: string;
    inclusions: string[];
    headline: string;
    /** e.g. "6 Nights 7 Days". Optional. */
    duration?: string;
  };
  pricedLines: Array<{
    label: string;
    amountAsWritten: string;
  }>;
  terms: {
    exclusions: string[];
    surcharges: string[];
    /** Cancellation and refund lines. Optional for back-compat. */
    cancellation?: string[];
    /** Standard check-out time from terms, e.g. "10 AM" or "10:00". Optional for back-compat. */
    standardCheckOutTime?: string | null;
    /** Standard check-in time from terms, e.g. "3 PM" or "15:00". Optional for back-compat. */
    standardCheckInTime?: string | null;
  };
  /**
   * Marketing claim lines found verbatim in the quote, e.g. "Transparent Pricing: No hidden costs".
   * Optional for backwards-compatibility with fixtures built before this field was added.
   */
  marketingClaims?: string[];
  /**
   * Itinerary items (optional for rules that don't need itinerary).
   */
  itinerary?: Array<{
    day: number;
    type: string;
    text: string;
  }>;
  /** Day headings, e.g. { day: 8, title: "Osaka City Tour" }. Optional for older fixtures. */
  dayTitles?: Array<{
    day: number;
    title: string;
  }>;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function ghost(
  category: GhostCategory,
  sourceText: string,
  reason: string,
  question: string,
): Ghost {
  return makeGhost({ category, sourceText, reason, question, componentKey: null });
}

/** Extract the first INR amount from a string like "₹1,36,654 per person" → paise, or null. */
function extractPaise(text: string): number | null {
  const match = /₹\s*([\d,]+)/.exec(text);
  if (!match?.[1]) return null;
  const rupees = parseInt(match[1].replace(/,/g, ''), 10);
  return isNaN(rupees) ? null : rupees * 100;
}

function matchesAny(text: string, patterns: RegExp[]): boolean {
  return patterns.some((p) => p.test(text));
}

// ── R-OCCUPANCY ───────────────────────────────────────────────────────────────

/**
 * R-OCCUPANCY – the quote is priced for more than one traveller or a shared room.
 * Raises when: traveller count > 1 OR room type indicates sharing (twin, double,
 * sharing). One adult in a room that does not say "shared" raises nothing.
 * A child or infant in the party raises a second ghost asking for child pricing.
 */
export function ruleOccupancy(result: ExtractionResultShape): Ghost[] {
  const { travellers, roomType } = result.header;
  const occ = parseOccupancy(travellers, roomType);
  const travellerCount = occ.adults ?? 1;

  const roomImpliesSharing = matchesAny(roomType, [
    /twin/i,
    /double/i,
    /sharing/i,
    /2\s*(beds?|adults?)/i,
  ]);

  const out: Ghost[] = [];
  if (travellerCount > 1 || roomImpliesSharing) {
    const who =
      travellerCount === 3
        ? '3 people in triple sharing'
        : travellerCount > 1
          ? `${travellerCount} people`
          : 'shared occupancy';
    out.push(
      ghost(
        'occupancy',
        `${travellers}, ${roomType}`,
        `The quote is priced for ${who}. The solo land rate is unknown — do not halve the price.`,
        `Could you confirm the land package price for a solo traveller in a single room?`,
      ),
    );
  }

  if (occ.children + occ.infants > 0) {
    const span = /\b(?:\d+|one|two|three|an?)?\s*(?:child(?:ren)?|kids?|chd|infants?|inf)\b[^,;]*/i.exec(travellers)?.[0]?.trim();
    out.push(
      makeGhost({
        category: 'occupancy',
        sourceText: span && span.length > 0 ? span : travellers,
        reason: `Child pricing is not shown. The quote lists ${span && span.length > 0 ? `“${span}”` : 'a child or infant'}, and a child or infant can be priced differently from an adult. The quote shows no separate child price.`,
        question:
          'How is the child or infant priced: is it part of the per-person price or charged separately, and what does it depend on (age, bed, meals)?',
        componentKey: null,
        rule: 'R2.3',
      }),
    );
  }
  return out;
}

// ── R-FLIGHTS ─────────────────────────────────────────────────────────────────

const FLIGHT_INCLUSION_PATTERNS = [/flights?/i, /airfare/i, /air ticket/i, /airline/i];
const FLIGHT_LINE_PATTERNS = [/flights?/i, /airfare/i, /air ticket/i];

/**
 * R-FLIGHTS – airfare not in inclusions and no priced flight line.
 */
export function ruleFlights(result: ExtractionResultShape): Ghost[] {
  const inclusionsText = result.header.inclusions.join(' ');
  const hasFlightInclusion = matchesAny(inclusionsText, FLIGHT_INCLUSION_PATTERNS);
  if (hasFlightInclusion) return [];

  const hasPricedFlight = result.pricedLines.some((line) =>
    matchesAny(line.label, FLIGHT_LINE_PATTERNS),
  );
  if (hasPricedFlight) return [];

  // Check exclusions for the "Airfare unless mentioned" clause
  const exclusionText = result.terms.exclusions.join(' ');
  const airfareExcluded = /airfare/i.test(exclusionText) || /air ticket/i.test(exclusionText);
  const sourceText = airfareExcluded
    ? result.terms.exclusions.find((e) => /airfare/i.test(e) || /air ticket/i.test(e)) ?? 'Airfare not mentioned in inclusions'
    : 'Airfare not mentioned in inclusions';

  return [
    ghost(
      'excluded',
      sourceText,
      `Flights are not listed under inclusions or as a priced line. The airfare cost is unknown.`,
      `Is international airfare included in this package, and if so, which flights?`,
    ),
  ];
}

// ── R-NOSHOW ──────────────────────────────────────────────────────────────────

const NO_HIDDEN_PATTERNS = [
  /no\s+hidden\s+costs?/i,
  /transparent\s+pricing/i,
  /no\s+hidden\s+charges?/i,
  /no\s+hidden\s+fees?/i,
];

/**
 * R-NOSHOW – "No hidden costs" claim but exclusions list is non-empty.
 * Checks: header.headline, priced line labels, and the dedicated marketingClaims[] field.
 */
export function ruleNoHiddenCosts(result: ExtractionResultShape): Ghost[] {
  const headline = result.header.headline;
  const pricedText = result.pricedLines.map((l) => l.label + ' ' + l.amountAsWritten).join(' ');
  const claims = (result.marketingClaims ?? []).join(' ');
  const allText = [headline, pricedText, claims].join(' ');

  const marketingClaim = NO_HIDDEN_PATTERNS.map((p) => {
    const match = p.exec(allText);
    return match?.[0];
  }).find(Boolean);

  if (!marketingClaim) return [];
  if (result.terms.exclusions.length === 0) return [];

  // Find the original claim text — prefer the full marketingClaims entry if available
  const sourceText =
    (result.marketingClaims ?? []).find((c) => NO_HIDDEN_PATTERNS.some((p) => p.test(c))) ??
    marketingClaim;

  const exclusionSummary = result.terms.exclusions.slice(0, 3).join('; ');

  return [
    ghost(
      'contradiction',
      sourceText,
      `The quote claims "${sourceText}" but lists exclusions: ${exclusionSummary}${result.terms.exclusions.length > 3 ? '; …' : ''}.`,
      `These items are listed as exclusions. Can you confirm whether any of them will add to the cost for my booking?`,
    ),
  ];
}

// ── R-VISA ────────────────────────────────────────────────────────────────────

/**
 * R-VISA – visa fee present but no breakdown (consulate + VFS + service).
 */
export function ruleVisa(result: ExtractionResultShape): Ghost[] {
  const visaLine = result.pricedLines.find((l) => /visa/i.test(l.label));
  if (!visaLine) return [];

  // Check if the amount text has a breakdown (multiple figures or keywords)
  const hasBreakdown =
    /consulate|vfs|service charge|processing/i.test(visaLine.amountAsWritten) ||
    // Multiple ₹ amounts = breakdown
    (visaLine.amountAsWritten.match(/₹/g) ?? []).length > 1;

  if (hasBreakdown) return [];

  return [
    ghost(
      'tax-treatment',
      `${visaLine.label}: ${visaLine.amountAsWritten}`,
      `The visa cost is shown as a single total without a breakdown of the consulate fee, VFS processing fee, and service charge. The figure may differ for a solo traveller.`,
      `Could you break down the visa fee: consulate fee, VFS fee, and your service charge separately?`,
    ),
  ];
}

// ── R-TAX ─────────────────────────────────────────────────────────────────────

/**
 * R-TAX – headline per-person × priced occupancy ≠ sum of non-tax priced lines.
 * Only fires when enough data is present to do the check.
 */
export function ruleTaxTreatment(result: ExtractionResultShape): Ghost[] {
  const headlinePaise = extractPaise(result.header.headline);
  if (headlinePaise === null) return [];

  // Extract the occupancy count from the travellers field
  const adultsMatch = /\b(\d+)\s*adults?\b/i.exec(result.header.travellers);
  const occupancy = adultsMatch?.[1] ? parseInt(adultsMatch[1], 10) : 1;

  if (result.pricedLines.length === 0) return [];

  // Sum all paise from priced lines (best effort: skip unparseable amounts)
  let pricedSum = 0;
  let parsedCount = 0;
  for (const line of result.pricedLines) {
    const paise = extractPaise(line.amountAsWritten);
    if (paise !== null) {
      pricedSum += paise;
      parsedCount++;
    }
  }
  if (parsedCount === 0) return [];

  const headlineTotal = headlinePaise * occupancy;
  const TAX_TOLERANCE = 100; // ₹1

  if (Math.abs(headlineTotal - pricedSum) > TAX_TOLERANCE) {
    return [
      ghost(
        'tax-treatment',
        result.header.headline,
        `The headline price (${result.header.headline}) × ${occupancy} = ₹${Math.floor(headlineTotal / 100).toLocaleString('en-IN')}, but the sum of the priced lines is ₹${Math.floor(pricedSum / 100).toLocaleString('en-IN')}. The headline likely includes GST and TCS which are not itemised.`,
        `Could you confirm which taxes are included in the headline price, and show the GST and TCS as separate lines?`,
      ),
    ];
  }
  return [];
}

// ── R-CHECKOUT ────────────────────────────────────────────────────────────────

/**
 * Parse a time string like "10 AM", "10:00", "3 PM", "15:00" → 24h minutes since midnight.
 * Returns null when not parseable.
 */
function parseTime(text: string): number | null {
  // "HH:MM" or "H:MM"
  const colonMatch = /\b(\d{1,2}):(\d{2})\b/.exec(text);
  if (colonMatch?.[1] && colonMatch[2]) {
    return parseInt(colonMatch[1], 10) * 60 + parseInt(colonMatch[2], 10);
  }
  // "10 AM" / "3 PM" / "noon" / "12 noon"
  if (/\bnoon\b/i.test(text)) return 12 * 60;
  const ampmMatch = /\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(text);
  if (ampmMatch?.[1]) {
    let h = parseInt(ampmMatch[1], 10);
    const m = ampmMatch[2] ? parseInt(ampmMatch[2], 10) : 0;
    const ampm = (ampmMatch[3] ?? '').toLowerCase();
    if (ampm === 'pm' && h < 12) h += 12;
    if (ampm === 'am' && h === 12) h = 0;
    return h * 60 + m;
  }
  return null;
}

/**
 * R-CHECKOUT – itinerary implies a check-out time that differs from the
 * standard check-out time stated in the terms.
 *
 * Example: itinerary says "Hotel check-out 12:00 noon" but terms state
 * "Standard check-out: 10 AM" → contradiction ghost.
 */
export function ruleCheckOutTime(result: ExtractionResultShape): Ghost[] {
  const standardCheckOut = result.terms.standardCheckOutTime;
  if (!standardCheckOut) return [];

  const standardMinutes = parseTime(standardCheckOut);
  if (standardMinutes === null) return [];

  // Look for check-out times in itinerary items
  const itinerary = result.itinerary ?? [];
  const ghosts: Ghost[] = [];

  for (const item of itinerary) {
    const text = item.text;
    // Look for a time in a check-out context
    const checkOutContextMatch = /check[\s-]?out.*?(\d{1,2}(?::\d{2})?\s*(?:am|pm|noon))/i.exec(text) ??
      /(\d{1,2}(?::\d{2})?\s*(?:am|pm|noon)).*check[\s-]?out/i.exec(text);

    if (!checkOutContextMatch?.[1]) continue;
    const itineraryMinutes = parseTime(checkOutContextMatch[1]);
    if (itineraryMinutes === null) continue;

    // Allow 0 tolerance — times must match exactly
    if (itineraryMinutes !== standardMinutes) {
      ghosts.push(
        ghost(
          'contradiction',
          text,
          `The itinerary states a check-out time of ${checkOutContextMatch[1]}, but the terms state the standard check-out is ${standardCheckOut}. The hotel may require an earlier departure than assumed.`,
          `Could you confirm whether the check-out time on the tour day is ${standardCheckOut} or later?`,
        ),
      );
    }
  }

  return ghosts;
}

// ── R-CITY-MISMATCH ───────────────────────────────────────────────────────────

/** City named in a day heading such as "Osaka City Tour", "Osaka Day Trip" or "Osaka Tour". */
export function cityFromTitle(title: string): string | null {
  const m = /^\s*([\p{L}][\p{L}\s.'-]*?)\s+(?:city\s+)?(?:day\s*)?(?:tour|trip)\s*$/iu.exec(title.trim());
  const city = m?.[1]?.trim();
  return city ? city : null;
}

const PICKUP_AT = /pick[\s-]?up(?:\s*(?:and|&|\/)\s*drop(?:[\s-]?off)?)?\s+(?:at|from)\s+([\p{L}][\p{L}'-]*(?:\s+[\p{L}][\p{L}'-]*)?)\s+(station|airport)/iu;

/** City and full phrase of a "pick up and drop at <City> station" wording, or null. */
export function pickupPlace(text: string): { city: string; phrase: string } | null {
  const m = PICKUP_AT.exec(text);
  if (!m?.[1] || !m[0]) return null;
  return { city: m[1], phrase: m[0] };
}

const norm = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/**
 * R-CITY-MISMATCH – a day is titled for one city but its tour starts and ends at
 * a station or airport in another ("Osaka City Tour" with "Pick up and drop at
 * Hiroshima station"). The journey between the two cities is implied, not priced.
 */
export function ruleCityMismatch(result: ExtractionResultShape): Ghost[] {
  const ghosts: Ghost[] = [];
  const seen = new Set<string>();
  for (const t of result.dayTitles ?? []) {
    const titleCity = cityFromTitle(t.title);
    if (!titleCity) continue;
    for (const item of (result.itinerary ?? []).filter((i) => i.day === t.day)) {
      const place = pickupPlace(item.text);
      if (!place) continue;
      const a = norm(titleCity);
      const b = norm(place.city);
      if (!a || !b || a === b || a.includes(b) || b.includes(a)) continue;
      const key = `${t.day}|${b}`;
      if (seen.has(key)) continue;
      seen.add(key);
      ghosts.push(
        ghost(
          'missing-leg',
          place.phrase,
          `Day ${t.day} is titled "${t.title}", but the tour starts and ends at ${place.city} ${/airport/i.test(place.phrase) ? 'airport' : 'station'}. Getting from ${titleCity} to ${place.city} and back is implied but has no ticket or price in the quote.`,
          `Day ${t.day} is titled "${t.title}" but says "${place.phrase}". Is the return train or transfer between ${titleCity} and ${place.city} included, and if not, what does it cost?`,
        ),
      );
    }
  }
  return ghosts;
}

// ── Combined rule runner ──────────────────────────────────────────────────────

/**
 * applyRules – run all deterministic rules and return the combined ghost list.
 */
export function applyRules(result: ExtractionResultShape): Ghost[] {
  return [
    ...ruleOccupancy(result),
    ...ruleFlights(result),
    ...ruleNoHiddenCosts(result),
    ...ruleVisa(result),
    ...ruleTaxTreatment(result),
    ...ruleCheckOutTime(result),
    ...ruleCityMismatch(result),
    ...applyEdgeRules(result),
  ];
}
