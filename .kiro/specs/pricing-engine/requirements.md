# Requirements: pricing engine

## Introduction
The pricing engine turns extracted quote components, traveller details and agency answers into a total the traveller can trust. It is pure TypeScript in `packages/engine`, used by the web app, the API and the MCP server. All rules in `.kiro/steering/pricing-rules.md` apply.

## Requirement 1: component states
**User story:** As a traveller, I want each cost to say whether it is known, included or unknown, so that I never mistake a missing price for a free one.

1. THE engine SHALL represent every component as exactly one of: `amount` (integer paise), `included` (confirmed zero), or `unknown`.
2. WHEN a component is `unknown` and required, THE engine SHALL return the total as `pending` with the list of unknown components.
3. THE engine SHALL NOT convert `unknown` to `0` under any input.

## Requirement 2: occupancy
**User story:** As a solo traveller, I want prices quoted for two people sharing flagged, so that I don't assume I'll pay the per-person figure.

1. WHEN the quote's priced occupancy is greater than the traveller count, THE engine SHALL mark the land price as `unknown` for this traveller and raise an `occupancy` ghost.
2. THE engine SHALL NOT derive a solo price by dividing, halving or scaling a shared price.
3. WHEN a confirmed solo land rate is supplied, THE engine SHALL replace the shared land rate with it and resolve the `occupancy` ghost.
4. WHEN the agency confirms the solo rate equals the shared per-person rate, THE engine SHALL accept it as confirmed.

## Requirement 3: single counting
1. THE engine SHALL count each component (visa, GST, TCS, transfers, tickets, flights) at most once, even if it appears in several places in the quote.
2. WHEN the same component is supplied twice with different amounts, THE engine SHALL raise a `contradiction` ghost and treat the component as `unknown` until resolved.

## Requirement 4: taxes
1. THE engine SHALL show TCS as a separate line labelled "recoverable when you file your income tax return" and include it in the amount payable.
2. WHEN the quote's headline per-person price, multiplied by priced occupancy, differs from the quote's own pre-tax land total by more than ₹1, THE engine SHALL raise a `tax-treatment` ghost explaining which taxes the headline includes.

## Requirement 5: comparison
**User story:** As a traveller with two offers, I want to know which is cheaper only when the comparison is fair.

1. WHEN both offers have complete totals covering the same component set, THE engine SHALL return the cheaper offer and the difference.
2. WHEN either total is pending, or the component sets differ, THE engine SHALL NOT rank the offers and SHALL list the missing components per offer.
3. WHEN a single unknown component is the only difference, THE engine SHALL return the break-even amount for that component.

## Requirement 6: money format
1. THE engine SHALL store money as integer paise and format INR with Indian digit grouping (₹1,30,329).

## Correctness properties (for property-based tests)
- P1: For any input with at least one required `unknown`, total is `pending`.
- P2: For any shared price p and occupancy n > 1, the solo land component is never `p / n`.
- P3: Supplying a confirmed solo rate never increases the number of land components (replacement, not addition).
- P4: The visa amount appears in the total at most once for any duplication of visa lines.
- P5: compare(a, b) never ranks when either side is pending.
- P6: compare(a, a) is a tie with zero difference.
- P7: format(parse(x)) round-trips for any integer paise value.
