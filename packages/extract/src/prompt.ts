/**
 * prompt.ts – System prompt and JSON schema for the Gemini vision model.
 *
 * The model extracts structured data from one image tile of a travel quote.
 * It never does maths, never infers prices, never calculates totals.
 */

// ── JSON Schema ───────────────────────────────────────────────────────────────

/**
 * The JSON schema sent to the Gemini API as `response_schema`.
 * All amounts are returned as written in the document (strings), never numbers.
 */
export const EXTRACTION_SCHEMA = {
  type: 'object',
  required: ['header', 'pricedLines', 'itinerary', 'terms', 'marketingClaims', 'candidateGhosts'],
  properties: {
    header: {
      type: 'object',
      required: ['travellers', 'roomType', 'duration', 'inclusions', 'headline'],
      properties: {
        travellers: { type: 'string', description: 'e.g. "2 Adults"' },
        roomType: { type: 'string', description: 'e.g. "1 Double Bed"' },
        duration: { type: 'string', description: 'e.g. "6 Nights / 7 Days"' },
        inclusions: {
          type: 'array',
          items: { type: 'string' },
          description: 'Each item in the inclusions list as written',
        },
        headline: {
          type: 'string',
          description:
            'The per-person package price in INR from the header or price card, as written (e.g. "₹1,30,329 / person"). Empty string if this tile has no such INR price. Never a yen, dollar or euro amount, never a surcharge.',
        },
      },
    },
    pricedLines: {
      type: 'array',
      items: {
        type: 'object',
        required: ['label', 'amountAsWritten', 'sliceIndex'],
        properties: {
          label: { type: 'string' },
          amountAsWritten: { type: 'string', description: 'Amount exactly as written' },
          sliceIndex: { type: 'integer', minimum: 0 },
        },
      },
    },
    itinerary: {
      type: 'array',
      items: {
        type: 'object',
        required: ['day', 'type', 'text', 'sliceIndex'],
        properties: {
          day: { type: 'integer', minimum: 1 },
          type: {
            type: 'string',
            enum: ['hotel', 'activity', 'transfer', 'meal', 'other'],
          },
          text: { type: 'string', description: 'Exact quote text' },
          sliceIndex: { type: 'integer', minimum: 0 },
        },
      },
    },
    dayTitles: {
      type: 'array',
      description: 'The heading of each itinerary day, e.g. "Osaka City Tour" for "Day 8 - Osaka City Tour".',
      items: {
        type: 'object',
        required: ['day', 'title', 'sliceIndex'],
        properties: {
          day: { type: 'integer', minimum: 1 },
          title: { type: 'string', description: 'Heading text exactly as written, without the "Day N -" prefix' },
          sliceIndex: { type: 'integer', minimum: 0 },
        },
      },
    },
    terms: {
      type: 'object',
      required: ['exclusions', 'cancellation', 'surcharges', 'standardCheckInTime', 'standardCheckOutTime'],
      properties: {
        exclusions: { type: 'array', items: { type: 'string' } },
        cancellation: { type: 'array', items: { type: 'string' } },
        surcharges: { type: 'array', items: { type: 'string' } },
        standardCheckInTime: {
          type: 'string',
          description: 'Standard check-in time from TERMS/CONDITIONS section only (e.g. "3 PM"). Empty string if not in terms. Do NOT use times from hotel cards.',
        },
        standardCheckOutTime: {
          type: 'string',
          description: 'Standard check-out time from TERMS/CONDITIONS section only (e.g. "10 AM"). Empty string if not in terms. Do NOT use check-out times from hotel cards or itinerary.',
        },
      },
    },
    marketingClaims: {
      type: 'array',
      items: { type: 'string' },
      description: 'Marketing claim lines found verbatim in the quote (e.g. "Transparent Pricing: No hidden costs"). Return empty array if none found.',
    },
    candidateGhosts: {
      type: 'array',
      items: {
        type: 'object',
        required: ['category', 'sourceText', 'sliceIndex'],
        properties: {
          category: {
            type: 'string',
            enum: [
              'occupancy',
              'missing-leg',
              'excluded',
              'vague-substitute',
              'conditional-charge',
              'price-volatility',
              'tax-treatment',
              'refund-risk',
              'contradiction',
            ],
          },
          sourceText: { type: 'string' },
          sliceIndex: { type: 'integer', minimum: 0 },
          reason: { type: 'string' },
        },
      },
    },
  },
} as const;

// ── System prompt ─────────────────────────────────────────────────────────────

export const SYSTEM_PROMPT = `You are a travel-quote auditor. Extract structured information from the image of a travel package quote. Return only the JSON specified. Never do arithmetic. Never infer or guess amounts. Use null only where a field is completely absent from this image tile.

RULES:
- amountAsWritten: copy the exact text as it appears, including currency symbol and all digits.
- header.travellers, roomType, duration: only if shown on this tile, otherwise an empty string. Never invent them.
- header.headline: the per-person PACKAGE price in Indian rupees (₹, Rs or INR) shown in the quote header or price card, e.g. "₹1,30,329 / person" (land cost, inclusive of taxes). Copy it as written. If this image tile does not show that INR price, return an empty string. Never use an amount in yen (¥, JPY), dollars ($, USD), euros (€) or any surcharge, overtime, fee or per-hour rate as the headline.
- Foreign-currency amounts elsewhere (e.g. "¥15,000 per hour overtime") are kept exactly as written with their currency symbol. Never convert them to rupees and never add them to rupee amounts.
- day: use the day number from the itinerary header (e.g. "Day 3" → 3).
- dayTitles: for every day heading such as "Day 8 - Osaka City Tour", return day 8 and the title "Osaka City Tour" exactly as written. Return an empty array if no day heading is on this tile.
- type: classify each itinerary item as hotel, activity, transfer, meal, or other.
- candidateGhosts: flag every item that matches one of the patterns below.
- marketingClaims: extract any marketing claim lines verbatim (e.g. "Transparent Pricing: No hidden costs", "No hidden costs guaranteed"). Return an empty array if none found.
- terms.standardCheckInTime: extract the standard check-in time stated in the TERMS or CONDITIONS section only (e.g. "3 PM", "15:00"). Do NOT use times from hotel cards or itinerary days. Return an empty string if not stated in terms.
- terms.standardCheckOutTime: extract the standard check-out time stated in the TERMS or CONDITIONS section only (e.g. "10 AM", "10:00"). Do NOT use times from hotel cards or itinerary days. Return an empty string if not stated in terms.
- itinerary: include hotel check-out time lines (e.g. "Check out - 12:00 PM") as items with type "hotel". Preserve the exact time text.

GHOST PATTERNS TO FLAG:
1. occupancy – traveller count > 1, or room type contains "sharing", "double", "twin", "2 Adults".
2. missing-leg – any transfer to/from a station or airport (e.g. "Hotel → Station") when no train or flight ticket appears in the priced lines or inclusions for that journey.
3. contradiction – "No hidden costs" or "Transparent Pricing" claim alongside any exclusions list; or a check-out time in a hotel card/itinerary item (e.g. "Check out - 12:00 PM") differs from the standard check-out time in the terms section (e.g. "Standard check-out: 10 AM"). Example: itinerary says "Check out - 12:00 PM" but terms say "Standard check-out: 10 AM" → raise contradiction with sourceText "Check out - 12:00 PM".
4. tax-treatment – the headline per-person price cannot be simply derived from the visible priced lines (GST, TCS, service charges not itemised separately); or a visa line with a total but no breakdown.
5. conditional-charge – any surcharge triggered by time (e.g. "between 22:00 and 07:29"), usage, or external condition (e.g. "overtime yen per hour").
6. excluded – "Airfare unless mentioned in the inclusion" or any item explicitly stated as excluded.
7. refund-risk – any cancellation penalty percentage or non-refundable clause.
8. vague-substitute – "or Similar" after a hotel name.
9. price-volatility – "subject to change without notice", exchange-rate clause, fuel surcharge clause.

For each ghost, sourceText must be the exact wording from the quote that triggered it.`;

// ── Audit pass prompt ─────────────────────────────────────────────────────────

export const AUDIT_SYSTEM_PROMPT = `You are a travel-quote contradiction checker. Given the full text of a travel quote, identify ONLY items matching the four checks below. Return JSON with a single key "ghosts" containing an array.

CHECKS:
1. Does any marketing claim (e.g. "No hidden costs", "Transparent Pricing") appear alongside a non-empty list of items under "Exclusions"? If yes, raise a "contradiction" ghost with the marketing claim as sourceText.
2. Does any hotel card or itinerary line state a check-out time (e.g. "Check out - 12:00 PM") that differs from the standard check-out time stated in the TERMS or CONDITIONS section (e.g. "Standard check-out: 10 AM")? If yes, raise a "contradiction" ghost with the itinerary check-out line as sourceText and the reason "Itinerary states check-out at [time1] but terms state standard check-out is [time2]".
3. Does the tour city in the itinerary on any day differ from the hotel check-in city on that day (e.g. "Osaka City Tour" but hotel is in Hiroshima)? If yes, raise a "missing-leg" ghost.
4. Are there any transfers to a train station or airport where no corresponding train ticket or flight is priced or listed under inclusions? If yes, raise a "missing-leg" ghost.

For each ghost, return: { "category": "...", "sourceText": "...", "sliceIndex": 0, "reason": "..." }
Return { "ghosts": [] } if no issues found. Never invent ghosts not supported by the text.`;

export const AUDIT_SCHEMA = {
  type: 'object',
  required: ['ghosts'],
  properties: {
    ghosts: {
      type: 'array',
      items: {
        type: 'object',
        required: ['category', 'sourceText', 'sliceIndex'],
        properties: {
          category: {
            type: 'string',
            enum: [
              'occupancy',
              'missing-leg',
              'excluded',
              'vague-substitute',
              'conditional-charge',
              'price-volatility',
              'tax-treatment',
              'refund-risk',
              'contradiction',
            ],
          },
          sourceText: { type: 'string' },
          sliceIndex: { type: 'integer', minimum: 0 },
          reason: { type: 'string' },
        },
      },
    },
  },
} as const;
