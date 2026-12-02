# Polish and preferences: design

## Merging (`packages/engine/src/merge.ts`)
`UiGhost.sources: {text, pageHint}[]`; `sourceText` and `pageHint` stay the first source's. `mergeKey(g)` = category plus topic (`c:<component>`, `r:<rule>`, `t:<wording>` for contradictions, `*` generic). R1.9 is treated as generic so it does not split the price-change group. `mergeGhosts` groups by key in order of first appearance; the merged ghost keeps the first id, unions sources (unique by normalised wording), is open if any member is open, and rebuilds its question only when members' questions differ (per-category wording; R1.2 lists the attractions). `buildGhosts` ends with `mergeGhosts`. Answers are unchanged: a component answer already updates every ghost with that component, and a merged ghost is one id.

Web: `placeSources` finds each source on the pages; `placements` keeps the first found (scroll target, reveal order, pinning), `sourcePlacements` has one per source. Each placed source gets a marker (`data-ghost` = ghost id, `data-source` = index, chip "label · 2 of 3").

## Layout
`.stage-wrap` is a flex column: `.stage-top` (legend, chip, filter), `ul.alerts` (hidden when empty), `.stage` (scroller), `.stage-dock` (actions, zoom row). Zoom buttons are a horizontal row of 40px squares (was stacked) so nothing overlays the page.

## True total
`<table>` with a `colgroup`: component column takes the room, state and amount columns are `width: 1%` and `nowrap`. `componentShortLabel` (engine) gives the short labels.

## Your trip (`packages/engine/src/preferences.ts`, `apps/web/src/lib/prefs.ts`)
`matchedPreferences(g, prefs)`: solo → occupancy or land component; vegetarian → R1.1 or an exclusion naming meals; bigSuitcases → R1.3 or a train-journey ghost; withFamily → occupancy, R1.2, R1.6. `rankGhosts` is a stable sort by number of matches (a permutation). `budgetCheck(total, budgetPaise)` returns none, waiting, within or over, in integer paise; a pending total never gives a number. `parseBudget` refuses zero, negative and junk. A collapsed `details` card under the panel tabs holds the toggles and the budget field.

## Scrubber
The currency exemption ("Rs 9876543210" is money) now needs a whole-word marker and looks at the full text before the number, so "yours 9876543210" is scrubbed. The property test avoids generating noise that ends in a currency marker and uses a fixed seed.
