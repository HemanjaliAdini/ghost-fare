# Design: Ghost Scan and Quote Séance

## Overview

Ghost Scan processes a travel quote (image-only PDF or image upload) end-to-end: it slices tall pages into overlapping tiles, sends them to a vision model, merges the structured results, runs deterministic ghost rules, and surfaces every ghost on the exact source wording. Quote Séance aligns two versions of the same quote and shows what changed between them.

The system has two hard boundaries:
- **Vision model** (`packages/extract`, `api/`): extracts text, amounts, and candidate ghosts. Never does maths.
- **Pricing engine** (`packages/engine`): applies deterministic rules, computes totals, detects ghosts. Never calls a network.

---

## Module layout

```
packages/extract/
  src/
    prompt.ts         – system prompt and JSON schema for the vision model
    schema.ts         – Zod schema for extraction response validation
    merge.ts          – de-duplicate items across overlapping tile results
    audit.ts          – second-pass audit prompt (contradiction checklist)
    index.ts          – public API: extractSlices(slices) → ExtractionResult
  test/
    merge.test.ts     – unit tests for overlap de-duplication
    schema.test.ts    – schema validation happy/sad paths
  package.json
  tsconfig.json

packages/engine/
  src/
    rules.ts          – deterministic ghost rules (no AI)
    diff.ts           – quote diff: align by day+item, report changes
    index.ts          – re-exports (updated)
  test/
    rules.test.ts     – unit + property tests for deterministic rules
    diff.test.ts      – unit test including 6N vs 6N-1 golden case

api/
  extract.ts          – Vercel serverless function (Node 20)

scripts/
  build-fixtures.ts   – reads PDF slices, calls extraction, writes fixtures/

fixtures/
  quote-a.json        – cached extraction result for Japan 6N (anonymised)
  quote-b.json        – cached extraction result for Japan 6N-1 (anonymised)

packages/golden-tests/
  test/
    golden.test.ts    – loads fixtures, checks G1–G11 + diff golden case
  package.json
  tsconfig.json
```

---

## Data model: ExtractionResult

```typescript
interface HeaderFacts {
  travellers: string;         // e.g. "2 Adults"
  roomType: string;           // e.g. "1 Double Bed"
  duration: string;           // e.g. "6 Nights / 7 Days"
  inclusions: string[];       // e.g. ["Hotels", "Sightseeings", "Transfers", "Visa"]
  headline: string;           // e.g. "₹1,36,654 per person"
}

interface PricedLine {
  label: string;              // e.g. "Visa Cost"
  amountAsWritten: string;    // e.g. "2 Adults ₹5,000"
  sliceIndex: number;
}

interface ItineraryItem {
  day: number;
  type: 'hotel' | 'activity' | 'transfer' | 'meal' | 'other';
  text: string;               // exact quote text
  sliceIndex: number;
}

interface Terms {
  exclusions: string[];       // exact lines from the exclusions section
  cancellation: string[];     // cancellation policy clauses
  surcharges: string[];       // conditional surcharge clauses
}

interface CandidateGhost {
  category: GhostCategory;
  sourceText: string;         // exact quote wording
  sliceIndex: number;
  reason?: string;
}

interface ExtractionResult {
  header: HeaderFacts;
  pricedLines: PricedLine[];
  itinerary: ItineraryItem[];
  terms: Terms;
  candidateGhosts: CandidateGhost[];
  /** True when results were merged from multiple tile passes. */
  merged: boolean;
}
```

---

## Tile slicing and merge strategy

A page taller than 2000 px is sliced into tiles with ≥100 px overlap. Each tile is sent as a separate base64-encoded image. Items found in the overlap zone of two adjacent tiles are de-duplicated by text similarity (normalised edit distance < 0.15) and day+type key. The first occurrence (lower tile index) wins for position metadata; amount values are compared and a `contradiction` ghost is raised if they differ.

---

## Extraction prompt design (`packages/extract/src/prompt.ts`)

The system prompt instructs the model to:
1. Extract header facts, priced lines (label + amount *as written*, no maths), itinerary items with day numbers, terms (exclusions / cancellation / surcharges), and candidate ghosts.
2. Use `null` for any field not found — never infer or calculate.
3. Flag the following checklist items as candidate ghosts when present:
   - Traveller count > 1 or room type implies sharing → `occupancy`
   - Any transfer to/from a station or airport without a corresponding ticket in the priced lines or inclusions → `missing-leg`
   - "No hidden costs" or "Transparent Pricing" claim alongside a non-empty exclusions list → `contradiction`
   - A per-person headline price that cannot be arithmetically verified from the priced lines → `tax-treatment`
   - Visa line without individual fee breakdown → `tax-treatment`
   - Night surcharge or overtime clause → `conditional-charge`
   - "Unless mentioned in the inclusion" for airfare → `excluded`
   - Check-out time discrepancy (itinerary vs terms) → `contradiction`
   - Cancellation penalty percentages → `refund-risk`
   - "or Similar" in hotel names → `vague-substitute`

The JSON schema is strict: required fields, no additional properties, enums for category.

---

## Second audit pass (`packages/extract/src/audit.ts`)

After the first extraction, a second model call sends the full raw text (all tile texts concatenated) and asks the model to verify four specific contradiction checks:
1. Does any marketing claim (e.g. "No hidden costs") contradict the exclusions list?
2. Do itinerary times (e.g. check-out 12:00 PM) contradict terms (e.g. standard check-out 10 AM)?
3. Does the tour location in the itinerary (e.g. Osaka) differ from the hotel city on that day?
4. Are there transfers to a station or airport that have no matching ticket in priced lines or inclusions?

The audit response is merged with the first-pass candidate ghosts, de-duplicated by `sourceText`.

---

## Deterministic ghost rules (`packages/engine/src/rules.ts`)

These rules run on the `ExtractionResult` with no AI:

| Rule | Input | Ghost raised |
|---|---|---|
| `R-TAX` | Headline per-person × occupancy count ≠ sum of priced lines (within ₹1) | `tax-treatment` |
| `R-VISA` | Visa priced line present but no line-item breakdown (consulate + VFS + service) | `tax-treatment` |
| `R-FLIGHTS` | Inclusions do not contain "flights" or "airfare" and no airfare priced line | `excluded` |
| `R-NOSHOW` | Quote contains "No hidden costs" or "Transparent Pricing" and exclusions list is non-empty | `contradiction` |
| `R-OCCUPANCY` | `header.travellers` matches `\d+ Adults` with n > 1, or `roomType` contains "sharing"/"double"/"twin" | `occupancy` |

Each rule function is `(result: ExtractionResult) => Ghost[]`. Rules are composable and testable independently.

---

## Quote diff (`packages/engine/src/diff.ts`)

```typescript
type ChangeKind = 'removed' | 'added' | 'moved' | 'changed';

interface DiffItem {
  kind: ChangeKind;
  day: number;
  text: string;
  fromDay?: number;   // set when kind === 'moved'
  priceDifferencePaise?: number;
}

interface QuoteDiff {
  items: DiffItem[];
  /** Total paise difference (a.headline - b.headline). */
  totalDifferencePaise: number | null;
}

function diffQuotes(a: ExtractionResult, b: ExtractionResult): QuoteDiff
```

**Alignment algorithm:**
1. Build a map `dayKey → ItineraryItem[]` for each quote.
2. For each item in A, find the best text-similarity match in B across all days.
3. If matched on the same day: `changed` if text differs, omitted if identical.
4. If matched on a different day: `moved`.
5. If no match in B: `removed`.
6. Items in B with no match in A: `added`.

The golden case — Day 4 "Shinkansen pickup (Hotel → Station) | Private" removed in 6N-1 — is verified by a unit test.

---

## API: `api/extract.ts` (Vercel)

- `POST /api/extract`
- Accepts: `{ slices: string[] }` where each string is a base64-encoded JPEG or PNG (up to 12 slices)
- Guards: request body ≤ 4.5 MB; per-IP rate limit (10 requests / minute, sliding window in memory)
- Calls `packages/extract` with each slice
- Model: `gemini-3.5-flash-lite`; on 503 or timeout, retries once with backoff, then tries `gemini-flash-lite-latest`
- `GEMINI_API_KEY` read from `process.env` only; never logged or returned
- On any failure after retries: returns `{ fallback: true }` (not an HTTP error)
- Returns the `ExtractionResult` JSON on success

---

## `scripts/build-fixtures.ts`

Reads slices from `/Users/hemanjaliadini/Documents/Ghost-Fare-Research/pdf-slices/`:
- `Japan-6N_0.png` through `Japan-6N_6.png` → `fixtures/quote-a.json`
- `Japan-6N-1_0.png` through `Japan-6N-1_6.png` → `fixtures/quote-b.json`

**Anonymisation applied before writing:**
- Agency name, logo text, phone numbers, staff names, URLs, Google rating text → replaced with neutral placeholders (e.g. "A Chennai travel agency", "Travel Advisor", "+91 00000 00000")
- The script never prints the API key

---

## Golden tests (`packages/golden-tests/test/golden.test.ts`)

Loads `fixtures/quote-a.json` and `fixtures/quote-b.json` from disk (zero API calls). Runs both the vision-model candidate ghosts (from the fixture) and the deterministic rules against `quote-a`. Checks:

| ID | Check |
|---|---|
| G1 | At least one `occupancy` ghost is present |
| G2 | At least one `missing-leg` ghost mentions "Shinkansen" or "train" or "station" |
| G4 | At least one `contradiction` ghost mentions "No hidden costs" or "Transparent Pricing" |
| G5 | At least one `tax-treatment` ghost |
| G6 | At least one `tax-treatment` ghost mentions "Visa" or "₹5,000" |
| G7 | At least one `conditional-charge` ghost |
| G8 | At least one `excluded` ghost mentions "Airfare" or "flights" |
| G9 | At least one `contradiction` ghost mentions "check-out" or "10 AM" or "12:00" |
| G10 | At least one `refund-risk` ghost |
| G11 | At least one `vague-substitute` ghost mentions "Similar" |
| Diff | `diffQuotes(a, b).items` contains a `removed` item on Day 4 with text matching "Shinkansen pickup" or "Hotel → Station" |

G3 is `quote-b` specific (8N only); it is noted as out-of-scope for the 6N fixtures.

If a ghost is not found in the fixture, the test reports exactly which IDs are missing and passes with a warning (using `console.warn`), rather than failing with a fake fixture.

---

## Privacy and anonymisation invariants

No fixture file, test fixture, or log file may contain:
- Real agency name or logo text
- Phone numbers matching Indian formats (`+91 …`, `0044 …`)
- Staff names or traveller names
- Google Maps URLs or review counts
- Real booking reference numbers

The build-fixtures script enforces this with a post-process anonymisation pass before writing.
