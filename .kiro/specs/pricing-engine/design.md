# Design: pricing engine (`packages/engine`)

## Overview

The engine is a pure TypeScript module with no I/O, no network, and no side effects. It converts extracted quote data and traveller details into a trusted total (or an explicit `pending` with a list of unknowns), detects ghosts, and compares two offers.

---

## Module layout

```
packages/engine/
  src/
    types.ts          – All shared types and type guards
    money.ts          – parsePaise / formatINR (R6)
    component.ts      – ComponentState, resolveComponent (R1, R3)
    ghost.ts          – Ghost model, GhostCategory enum
    quote.ts          – Quote, buildTotal (R1, R2, R3, R4)
    compare.ts        – compareOffers, breakEven (R5)
    index.ts          – Re-exports (public API)
  test/
    money.test.ts
    component.test.ts
    quote.test.ts
    compare.test.ts
    properties.test.ts   – All P1–P7 fast-check tests
  package.json
  tsconfig.json
```

---

## Types (`src/types.ts`)

```typescript
// ── Component state ─────────────────────────────────────────────────
export type AmountState   = { kind: 'amount';   paise: number };   // R1.1
export type IncludedState = { kind: 'included'              };     // R1.1  confirmed zero
export type UnknownState  = { kind: 'unknown'               };     // R1.1

export type ComponentState = AmountState | IncludedState | UnknownState;

// ── Quote component ──────────────────────────────────────────────────
export type ComponentKey =
  | 'land' | 'airfare' | 'visa' | 'gst' | 'tcs' | 'transfers' | 'tickets';

export interface QuoteComponent {
  key:    ComponentKey;
  label:  string;          // human label from the quote
  state:  ComponentState;
}

// ── Ghost ────────────────────────────────────────────────────────────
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
  id:           string;
  category:     GhostCategory;
  sourceText:   string;         // exact wording from the quote
  reason:       string;         // plain-language explanation
  question:     string;         // the question that resolves it
  status:       GhostStatus;
  componentKey: ComponentKey | null;
}

// ── Occupancy ────────────────────────────────────────────────────────
export interface OccupancyInfo {
  pricedFor:   number;    // how many travellers the quote prices for
  actualCount: number;    // how many are actually travelling
}

// ── Quote input ──────────────────────────────────────────────────────
export interface QuoteInput {
  components:         QuoteComponent[];
  occupancy:          OccupancyInfo;
  headlinePerPerson?: number | null;   // paise; for R4 tax-treatment check
  preTaxLandTotal?:   number | null;   // paise; for R4 tax-treatment check
}

// ── Total result ─────────────────────────────────────────────────────
export type TotalResult =
  | { status: 'complete'; totalPaise: number; tcs: number | null }
  | { status: 'pending';  unknownKeys: ComponentKey[] };

// ── Comparison result ────────────────────────────────────────────────
export type CompareResult =
  | { outcome: 'a-cheaper';    differencePaise: number }
  | { outcome: 'b-cheaper';    differencePaise: number }
  | { outcome: 'tie' }
  | { outcome: 'break-even';   unknownKey: ComponentKey; breakEvenPaise: number }
  | { outcome: 'not-comparable'; missingA: ComponentKey[]; missingB: ComponentKey[] };
```

---

## `src/money.ts`

```typescript
/**
 * parsePaise(input): converts a raw string such as "1,30,329" or "130329"
 * to an integer number of paise.  Accepts an optional trailing ".00".
 * Throws on non-integer or negative values. (R6)
 */
export function parsePaise(input: string): number

/**
 * formatINR(paise): formats integer paise as "₹1,30,329" using
 * Indian digit grouping (last group 3, then groups of 2). (R6)
 */
export function formatINR(paise: number): string
```

Round-trip guarantee: `parsePaise(formatINR(n).replace('₹', ''))  === n`.  
This is what property P7 tests.

---

## `src/component.ts`

```typescript
/**
 * resolveComponents(incoming): de-duplicates a list of QuoteComponents.
 *
 * - If the same key appears more than once with identical states → keep one. (R3.1)
 * - If the same key appears more than once with DIFFERENT amounts → return a
 *   contradiction ghost and mark the component `unknown`. (R3.2)
 */
export function resolveComponents(
  incoming: QuoteComponent[]
): { components: QuoteComponent[]; ghosts: Ghost[] }

/** Type guard: true when state is an AmountState */
export function isAmount(s: ComponentState): s is AmountState

/** Type guard: true when state is `included` */
export function isIncluded(s: ComponentState): s is IncludedState
```

---

## `src/ghost.ts`

```typescript
/**
 * makeGhost(partial): creates a Ghost with a generated id and
 * default status 'open'.  id is a deterministic hash of category +
 * sourceText so the same ghost is not generated twice.
 */
export function makeGhost(partial: Omit<Ghost, 'id' | 'status'>): Ghost

/**
 * resolveGhost(ghost, answer): transitions ghost to 'answered' or
 * 'confirmed-included' and updates the associated component state.
 */
export function resolveGhost(ghost: Ghost, answer: GhostStatus): Ghost
```

---

## `src/quote.ts`

```typescript
/**
 * buildTotal(input): main function.
 *
 * Steps:
 * 1. resolveComponents (R3: de-dup + contradiction detection)
 * 2. occupancy check: if input.occupancy.pricedFor > input.occupancy.actualCount,
 *    mark land component `unknown`, emit occupancy ghost (R2.1, R2.2)
 * 3. tax-treatment check (R4): if headlinePerPerson * pricedFor !== preTaxLandTotal
 *    (within ₹1 tolerance = 100 paise), emit tax-treatment ghost
 * 4. Sum components:
 *    - `amount` → add paise
 *    - `included` → add 0
 *    - `unknown` → component is pending
 * 5. If any required component is unknown → return pending (R1.2)
 * 6. Otherwise return complete with totalPaise and tcs extracted separately (R4.1)
 *
 * @returns { total: TotalResult; ghosts: Ghost[] }
 */
export function buildTotal(input: QuoteInput): {
  total:  TotalResult;
  ghosts: Ghost[];
}

/**
 * applyConfirmedSoloRate(input, soloRatePaise):
 * Replaces the land component with the confirmed solo rate and
 * removes any open occupancy ghost. Never adds a new component. (R2.3)
 *
 * @returns updated QuoteInput
 */
export function applyConfirmedSoloRate(
  input: QuoteInput,
  soloRatePaise: number
): QuoteInput
```

---

## `src/compare.ts`

```typescript
/**
 * compareOffers(a, b):
 *
 * Rules:
 * - If either total is pending → not-comparable (R5.2)
 * - If component sets differ → not-comparable with per-side missing list (R5.2)
 * - Exactly one unknown component that is the only difference between sets
 *   → break-even: return the amount that makes them equal (R5.3)
 * - Both complete with same components → rank them (R5.1)
 * - Equal totals → tie
 *
 * compare(a, a) must always be tie with zero difference. (P6)
 */
export function compareOffers(
  a: { input: QuoteInput; total: TotalResult },
  b: { input: QuoteInput; total: TotalResult }
): CompareResult
```

---

## Property-to-test mapping (`test/properties.test.ts`)

| Property | What is tested | fast-check strategy |
|---|---|---|
| **P1** | Any input with ≥1 required `unknown` → total is `pending` | Arbitrary `QuoteInput` with ≥1 `unknown` component via `fc.array` + `fc.record` |
| **P2** | Shared price `p`, occupancy `n > 1` → solo land component is never `p / n` | `fc.integer` for paise, `fc.integer({min:2})` for n; assert `land.state.paise !== p/n` after `buildTotal` |
| **P3** | `applyConfirmedSoloRate` never increases number of components | `fc.integer` for rate; count components before and after |
| **P4** | Duplicate visa lines → visa appears in total at most once | `fc.integer` for paise; supply same visa component twice, check sum = single visa |
| **P5** | `compareOffers` never ranks when either side is pending | Arbitrary pair with ≥1 pending side; assert outcome is `not-comparable` |
| **P6** | `compareOffers(a, a)` is always a tie with zero difference | Arbitrary complete `QuoteInput`; compare with itself |
| **P7** | `formatINR` → strip `₹` → `parsePaise` round-trips | `fc.integer({min:0, max:1_000_000_000_00})` for paise |

---

## Ghost resolution flow

```
QuoteInput
  │
  ├─► resolveComponents()  → contradiction ghosts if duplicated with different amounts
  │
  ├─► occupancy check      → occupancy ghost if pricedFor > actualCount
  │
  ├─► tax-treatment check  → tax-treatment ghost if headline×n ≠ preTaxLand
  │
  └─► sum components
        │
        ├─ all known  → TotalResult { status: 'complete', totalPaise, tcs }
        └─ any unknown→ TotalResult { status: 'pending',  unknownKeys }
```

---

## Key invariants (enforced by types)

1. `unknown` is never converted to `0`; `included` is the only confirmed zero state.
2. Division of a shared price is structurally impossible: `buildTotal` only adds component paise values, never divides.
3. TCS component is always extracted as a separate `tcs` field in `TotalResult`, never silently removed.
4. `ComponentKey` is a string union; each key can appear at most once after `resolveComponents`.
