# Edge cases and real-traveller scenarios: design

Implements `requirements.md` in this folder. All rules are pure functions in `packages/engine`. Nothing here calls a model or the network.

## Decisions

1. **Categories stay as they are.** The spec says "cost-not-priced" and "condition ghost". `pricing-rules.md` fixes the nine ghost categories and every one is wired through the UI groups, labels and MCP output, so no tenth category is added. Mapping:

   | Spec wording | Category used |
   |---|---|
   | cost-not-priced (R1.1, R1.2, R1.6) | `excluded` ("Not included") |
   | condition (R1.3, R1.5, R1.8, R1.10) | `conditional-charge` |
   | R1.4 return journey | `missing-leg` |
   | R1.7 visa | `tax-treatment` |
   | R1.9 season | `price-volatility` |
   | R1.11 disruption | `refund-risk` (it is a refund term) |

2. **Ghost title.** The spec gives each ghost a title ("Lunches and dinners are not included"). `Ghost` has no title field, so the title is the first sentence of `reason`. The UI label still comes from the category.

3. **`Ghost.rule` (optional).** New field naming the edge rule that raised the ghost (`"R1.1"` … `"R2.3"`). It has three jobs: the session uses it to pick the strict de-duplication path, R1.9 uses it to mark the existing ghost it merged into, and the golden report uses it to list which rules fire. Existing ghosts have no `rule`.

4. **De-duplication (R1.12).** Two paths in `buildGhosts`:
   - Old rules (no `rule`): unchanged. A rule ghost is dropped when a ghost of the same category already covers the same component or overlaps its wording.
   - Edge rules (`rule` set): dropped only when a ghost of the same category has the same normalised wording. Containment is not used, because one exclusions line ("Travel Insurance, city taxes, meals, personal expenses…") is already a model ghost, and each edge rule asks a different question about a different part of it. Each edge rule cites the narrowest exact wording that triggers it (for example "Travel Insurance"), so it can sit on the right words on the page.
   - Edge rules never fire for something an existing rule covers: R1.4 does not fire on a day that has a Shinkansen item (G2 covers it), R1.7 does not fire when `ruleVisa` already covers a priced visa line (G6), and R1.9 merges into an existing `price-volatility` ghost by appending its reason once.
   - Final guard: no two session ghosts share category and normalised wording.

5. **Idempotent.** Rules are pure; `buildGhosts` resets the id counter. Feeding a session's ghosts back in as model candidates and rebuilding gives the same ghost list.

6. **No invented prices.** Edge rule text is built from fixed wording plus quoted spans. It never contains a currency amount that is not a substring of the quote. A test checks every edge ghost against the quote text.

7. **Component keys.** Edge ghosts name their component explicitly (`null` for most). Only R1.4 (`tickets`) and R1.7 (`visa`) touch the total, because a missing journey and a visa fee are real components. The others are conditions to ask about and do not hold the total back, like the existing surcharge ghosts.

## R1 rules (`packages/engine/src/edge-rules.ts`)

Input is `ExtractionResultShape`, extended with optional `terms.cancellation` and `header.duration`. All matching is case-insensitive.

| Rule | Fires when | Does not fire when | Source wording |
|---|---|---|---|
| R1.1 meals | itinerary has `meal` items and all are breakfast | any meal item is not breakfast, or there are no meal items | first breakfast item |
| R1.2 tickets | an `activity` item names an attraction (tour, sky deck, museum, park, theme park, cruise, ropeway …) and does not say tickets or entry are included. One ghost per day | item says "ticket(s)/entry included"; item is not an attraction ("Explore … District") | head of the first item of the day |
| R1.3 luggage | a Shinkansen or bullet-train item exists and no text mentions luggage, suitcase, forwarding or porter | no train item, or luggage handling is mentioned | first train item, text before `|` |
| R1.4 return | day titles or airport lines give a stay path, the departure city was visited earlier, differs from the last stay, and the departure day has no train item | departure city equals last stay; no earlier visit; a Shinkansen item is on that day (G2 covers it) | the departure title or airport line |
| R1.5 city tax | hotel items exist and no text says city, accommodation or hotel tax | the quote names city tax anywhere | first hotel item |
| R1.6 insurance | no insurance is mentioned, or it appears in exclusions | insurance is listed as included | "Travel Insurance" span of the exclusion, or "Travel insurance not mentioned" |
| R1.7 visa process | visa is in inclusions with no priced visa line, and nothing mentions an application centre, service charge, documents or a personal visit | a priced visa line exists (covered by `ruleVisa`); process wording present | "Visa" inclusion |
| R1.8 cash and card | payments, forex or personal-expenses wording in exclusions or surcharges. At most one ghost | no such wording | the matched span |
| R1.9 season | price may change ("subject to change", "may change") and no month, year or date fixes the travel period | no such wording; a date or month is present | the "subject to change" sentence. Merges into an existing `price-volatility` ghost |
| R1.10 shop visits | a tour item says "shopping stop", "shop visit", "souvenir stop" | "Shopping Street" (a place name) | the matched span |
| R1.11 disruption | cancellation or terms say no refund for unused services, and an itinerary item needs a train, ferry, cruise, ropeway or flight | no such clause; no transport-dependent item | the clause |

The quotes A, B and C are the golden data. Which rules fire on them is fixed in `packages/golden-tests` and written to the "Real-traveller checks" table.

## R2 input robustness

- **`money.ts`: `parseAmount(raw)`** returns `{ ok: true, paise } | { ok: false, message }`. Integer arithmetic only (BigInt), no floats. Grammar: optional `₹`, `Rs`, `Rs.` or `INR`; digits with Indian or Western grouping; up to two decimals; optional `L`, `lac`, `lakh`, `k`, `thousand`, `cr`, `crore`; optional trailing `/-` or `only`. Rejects negatives, other currency symbols or codes, more than two decimals after scaling, and anything it cannot read. A typed `0` is still accepted as an explicit zero, as before (the MCP `assess_quote` tool relies on it). `formatINRExact(paise)` prints decimals when needed so `parseAmount(formatINRExact(x)).paise === x`. `parseRupees` stays as a thin wrapper.
- **`headline.ts`: `parseHeadline(text)`** returns `{ paise, basis, currency }`. Basis is `per-person`, `per-couple`, `total` or `unknown`. Per-couple is never halved. `parseHeadlinePaise` in `diff.ts` delegates to it.
- **`occupancy.ts`: `parseOccupancy(travellers, roomType)`** returns adults, children, infants and a sharing kind (`single`, `double`, `triple`, `family`, `unknown`). `ruleOccupancy` uses it. Existing contract kept: explicit double or twin wording in the room type still raises the shared-room ghost, even for one adult. A child or infant adds a separate occupancy ghost asking for child pricing (R2.3).
- **Zero-ghost scan (R2.4).** When the quote is for one traveller, `newSession` seeds each component from its own quoted line (Land Cost, GST, TCS, Visa) only when no ghost refers to it, and only when the seeded parts add up to the quote's own "Total Cost" line if there is one. Otherwise components stay unknown and the total stays pending. The scan view shows "No ghosts found in this quote" and still draws the ledger.
- **Séance (R2.5).** `buildSeance` also returns `identical`, `likeForLike` and `warnings`. Currency is read from each headline. Different known currencies: no difference, no conversion. Different night counts or traveller counts: difference is shown with a not-like-for-like warning and the headline does not say "cheaper". Different headline bases (per person vs per couple): no difference. Identical quotes: "These two quotes are identical."
- **Upload (R2.6).** `apps/web/src/lib/upload-messages.ts` holds the pure message logic: HEIC detection, PDF error classification (password, corrupt), size check on slices, status-code messages, page-cap notice, "does not look like a travel quote". `upload.ts` and `main.ts` call it. `api/extract.ts` returns the same size hint text with a `code`.
- **Privacy (R2.7).** `privacy.ts: scrubPersonal(text)` removes emails, URLs, phone-like digit runs (9+ digits, not after a currency marker), passport and PAN-like ids, and honorific names. `buildAskMessage` applies it to every line. The fixed greeting names no one.

## R3 reporting

- `packages/golden-tests/src/golden.ts` gains `REAL_TRAVELLER` (rule id, description, expected fire per quote) and `edgeFindings(quote)`.
- `scripts/golden-report.ts` prints and writes a second table "Real-traveller checks" after the 31-row table.
- `golden.test.ts` asserts the expectations, so the table cannot drift from the code.
- README: accuracy section keeps the 31/31 table, adds the second table, and gets an "Edge cases we handle" section.

## Files

New: `packages/engine/src/{edge-rules,headline,occupancy,privacy}.ts`, `apps/web/src/lib/upload-messages.ts`, tests beside each.
Changed: `types.ts`, `ghost.ts`, `rules.ts`, `session.ts`, `seance.ts`, `diff.ts`, `money.ts`, `index.ts`, `apps/web/src/lib/upload.ts`, `apps/web/src/main.ts`, `api/extract.ts`, `packages/mcp/src/tools.ts` (adds `warnings`), golden files, README, `docs/golden-report.md`.
