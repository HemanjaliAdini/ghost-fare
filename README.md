# Ghost Fare

[![CI](https://github.com/HemanjaliAdini/ghost-fare/actions/workflows/ci.yml/badge.svg)](https://github.com/HemanjaliAdini/ghost-fare/actions/workflows/ci.yml)

Upload a travel quote and ghosts appear on the exact wording that hides a cost. Answer them with the agency's replies and the true total appears.

**Live (no login):** https://ghost-fare.vercel.app · **Devpost:** https://devpost.com/software/ghost-fare · **Build story:** [dev.to](https://dev.to/hemanjali_adini_048197758/my-travel-quote-said-no-hidden-costs-i-built-ghost-fare-with-kiro-to-find-them-3lkn)

[![Watch the 2-minute demo](https://img.youtube.com/vi/232x0RMw76U/maxresdefault.jpg)](https://youtu.be/232x0RMw76U)

▶️ **[Watch the 2-minute demo on YouTube](https://youtu.be/232x0RMw76U)**. Built entirely with Kiro (CLI and IDE): 9 specs, steering, 2 custom agents, hooks, an MCP server packaged as a Kiro power, property-based tests, and over 25 logged Kiro sessions.

![Ghost Fare: ghosts on a real quote](docs/img/hero.png)

## The costume: every spooky element tells you something

Ghost Fare is entered in the **Costume Contest**. The haunting is not decoration. Each spooky element is a piece of information about the quote:

| Spooky element | What it tells you |
|---|---|
| 👻 A **ghost rises off the words** and they glow | A cost the agency didn't price is hiding in that wording |
| 👻 A **glowing ghost on each card** in the ghost queue | Each card is one open question for the agency; its colour says which kind |
| 🟠 An **amber** ghost | A cost with no price at all (train tickets, airfare, GST, the solo price) |
| 🩵 A **teal** ghost | A condition that can cost you later (surcharges, "or similar" hotels, refund terms) |
| 🔴 A **red** ghost and the "Claim contradicted" warning | The quote's own promise ("No hidden costs") is contradicted by its fine print |
| 👥 One ghost, **"3 places in the quote"** | The same hidden cost is repeated in several places, so it is counted once |
| 🕯️ **Holding a séance** | Two versions of a quote are compared, and the price gap is shown next to what **vanished**, **moved** or **changed** |
| ✨ A ghost is **banished**: it dissolves into wisps and its queue icon turns hollow and green | The agency answered, so that cost is now known |
| ⏳ The **true total stays pending** | At least one cost is still unknown, and an unknown cost is never counted as zero |

The haunting stays calm and readable: the quote page itself is never covered, every ghost also has a plain text label (so nothing depends on colour alone), and the motion switches off under `prefers-reduced-motion`.

## What it does

1. **Ghost Scan.** Upload an image-only PDF. A vision model copies out the text, and the app draws a labelled ghost on each unpriced cost: shared-room prices, missing train legs, exclusions, "or similar" hotels, night surcharges, refund terms. The model only extracts; every total comes from a deterministic pricing engine, and a cost with no confirmed amount is unknown, never zero.
2. **Quote Séance.** Compare two versions of a quote and see what vanished when the price dropped, with the price gap next to each removed item.
3. **Ask & Banish.** Draft one polite question covering only the open ghosts, copy it or send it on WhatsApp (you pick the contact). Enter the reply and each ghost is banished until the true total appears.

Ghosts that ask the same question are merged into one ghost with several places in the quote (Quote A: 16 ghosts, B: 15, C: 19). A "Your trip" card re-ranks the queue and checks an optional budget.

Three anonymised real quotes (A: 6N, B: 6N-1, C: 8N, Japan, 2 adults, quoted in INR) load from cached results and make no API calls. Deep links: `#scan=a`, `#scan=b`, `#scan=c`, `#seance`.

## How Kiro built this

- **Steering:** [`.kiro/steering/`](.kiro/steering) holds the product rules, the non-negotiable pricing rules (unknown is never zero, never divide a shared price, the AI never does maths) and the tech stack. Every rule has a property test.
- **Specs:** each feature was specified before it was built.
  - Pricing engine: [requirements](.kiro/specs/pricing-engine/requirements.md), [design](.kiro/specs/pricing-engine/design.md), [tasks](.kiro/specs/pricing-engine/tasks.md)
  - Ghost Scan and Séance: [requirements](.kiro/specs/ghost-scan/requirements.md), [design](.kiro/specs/ghost-scan/design.md), [tasks](.kiro/specs/ghost-scan/tasks.md)
  - Ghost Audit power: [requirements](.kiro/specs/ghost-audit-power/requirements.md), [design](.kiro/specs/ghost-audit-power/design.md), [tasks](.kiro/specs/ghost-audit-power/tasks.md)
  - Edge cases and real-traveller scenarios: [requirements](.kiro/specs/edge-cases/requirements.md), [design](.kiro/specs/edge-cases/design.md), [tasks](.kiro/specs/edge-cases/tasks.md)
  - Earlier specs: [solo-quote](.kiro/specs/solo-quote/requirements.md), [landing-redesign](.kiro/specs/landing-redesign/requirements.md)
- **Workspace redesign:** the app views follow a dark command-screen layout (ghost queue, full-bleed quote stage, True total / Ghost / Message panel). Spec: [requirements](.kiro/specs/workspace-redesign/requirements.md), [design](.kiro/specs/workspace-redesign/design.md), [tasks](.kiro/specs/workspace-redesign/tasks.md).
- **Hooks:** [`.kiro/hooks/`](.kiro/hooks) blocks writes that contain API-key patterns, runs the tests when engine code is saved, and regenerates README context on request. What they did is recorded in [`docs/kiro-sessions/hooks.log`](docs/kiro-sessions/hooks.log).
- **Agents:** [`quote-auditor`](.kiro/agents/quote-auditor.json) audits a quote with the Ghost Audit tools and can only write to `audits/` (see [`audits/quote-a-audit.md`](audits/quote-a-audit.md)). [`ghost-fare`](.kiro/agents/ghost-fare.json) is the development agent.
- **Power:** [`power/ghost-audit`](power/ghost-audit) is a stdio MCP server (`extract_quote`, `assess_quote`, `diff_quotes`, `draft_agency_message`), steering and a skill, so any developer can audit quotes inside Kiro. Source is in `packages/mcp`.
- **Experiments:** two alternative designs were built with Kiro and reviewed, then left out of the app for clarity: a full haunting pass (rising ghosts, lantern reveal, Web Audio sound, display fonts, gentle mode; runs 26–28) on the [`haunting-experiments`](https://github.com/HemanjaliAdini/ghost-fare/tree/haunting-experiments) branch, and a lamplit backdrop with numbered labels (run 29) on [`backdrop-experiment`](https://github.com/HemanjaliAdini/ghost-fare/tree/backdrop-experiment).
- **Kiro IDE:** the IDE agent wrote the [`engine-tests-on-save`](.kiro/hooks/engine-tests-on-save.json) hook, which runs the engine tests whenever an engine file is saved.
- **Session logs:** [`docs/kiro-sessions/`](docs/kiro-sessions) has one log per working session, including the dead ends and the fixes.
- **A golden test caught a real bug.** Quote Séance must report Day 4 "Shinkansen pickup (Hotel → Station)" as removed in 6N-1. The golden test failed because the diff matched it to "Station → Hotel" (about 85% text similarity) and reported nothing removed. The fix made direction part of the match and added a property test. See [`03-diff-and-contradictions.log`](docs/kiro-sessions/03-diff-and-contradictions.log) and [`04-diff-fixes.log`](docs/kiro-sessions/04-diff-fixes.log).
- **Legacy prototype:** an early throwaway prototype (not part of the shipped app) is kept in `legacy/` for transparency. Everything in `apps/`, `packages/`, `api/` and `power/` was written by Kiro.

## Accuracy on real quotes

The golden ghosts G1–G11 from the [ghost-scan requirements](.kiro/specs/ghost-scan/requirements.md), checked against the cached extraction of each quote (model candidates plus the engine's deterministic rules, which is what the app shows). Regenerate with `npx tsx scripts/golden-report.ts --write`; the same checks run in `npm test`. Also in [`docs/golden-report.md`](docs/golden-report.md).

| Ghost | Description | Expected in | Found | Matched ghost label |
|---|---|---|---|---|
| G1 | Occupancy: "2 Adults", "1 Double Bed" priced for two | A (6N) | yes | Shared-room price: “2 Adults” (+2 more places in the quote) |
| G1 | Occupancy: "2 Adults", "1 Double Bed" priced for two | B (6N-1) | yes | Shared-room price: “2 Adults” (+1 more place in the quote) |
| G1 | Occupancy: "2 Adults", "1 Double Bed" priced for two | C (8N) | yes | Shared-room price: “2 Adults” (+4 more places in the quote) |
| G2 | Shinkansen pickup with no train ticket | A (6N) | yes | Journey not priced: “Shinkansen pickup (Hotel → Station) \| Private(Alphard/Noah x…” (+1 more place in the quote) |
| G2 | Shinkansen pickup with no train ticket | B (6N-1) | yes | Journey not priced: “Shinkansen pickup (Station → Hotel) \| Private(Alphard/Noah x…” |
| G2 | Shinkansen pickup with no train ticket | C (8N) | yes | Journey not priced: “Shinkansen pickup (Hotel → Station)” (+2 more places in the quote) |
| G3 | Day 8 "Osaka City Tour" but pick up and drop at Hiroshima station; no train listed | C (8N) | yes | Journey not priced: “Day 8: Hiroshima day tour - Pick up and drop at Hiroshima st…” (+2 more places in the quote) |
| G4 | "No hidden costs" vs the exclusions list | A (6N) | yes | Quote disagrees: “Transparent Pricing: No hidden costs. Just honest prices you…” |
| G4 | "No hidden costs" vs the exclusions list | B (6N-1) | yes | Quote disagrees: “Transparent Pricing: No hidden costs. Just honest prices you…” |
| G4 | "No hidden costs" vs the exclusions list | C (8N) | yes | Quote disagrees: “Transparent Pricing: No hidden costs. Just honest prices you…” |
| G5 | Headline "inclusive of taxes" vs GST and TCS | A (6N) | yes | Tax unclear: “₹1,36,654 / person” |
| G5 | Headline "inclusive of taxes" vs GST and TCS | B (6N-1) | yes | Tax unclear: “₹1,30,329 /person” |
| G5 | Headline "inclusive of taxes" vs GST and TCS | C (8N) | yes | Tax unclear: “land cost (inclusive of taxes)” |
| G6 | Visa ₹5,000 for 2 adults, no breakdown | A (6N) | yes | Tax unclear: “Visa Cost :: 5,000” |
| G6 | Visa ₹5,000 for 2 adults, no breakdown | B (6N-1) | yes | Tax unclear: “Visa Cost :: 5,000” |
| G6 | Visa ₹5,000 for 2 adults, no breakdown | C (8N) | yes | Tax unclear: “Visa Cost” |
| G7 | Night-pickup surcharge and 10-hour overtime | A (6N) | yes | Possible surcharge: “Any usage beyond 10 hours will attract overtime charges, pay…” (+1 more place in the quote) |
| G7 | Night-pickup surcharge and 10-hour overtime | B (6N-1) | yes | Possible surcharge: “Any usage beyond 10 hours will attract overtime charges, pay…” (+1 more place in the quote) |
| G7 | Night-pickup surcharge and 10-hour overtime | C (8N) | yes | Possible surcharge: “applicable overtime charges” (+2 more places in the quote) |
| G8 | "Airfare unless mentioned in the inclusion" | A (6N) | yes | Not included: “Airfare unless mentioned in the inclusion.” |
| G8 | "Airfare unless mentioned in the inclusion" | B (6N-1) | yes | Not included: “Airfare unless mentioned in the inclusion.” |
| G8 | "Airfare unless mentioned in the inclusion" | C (8N) | yes | Not included: “Airfare unless mentioned in the inclusion.” (+1 more place in the quote) |
| G9 | Check-out 12:00 PM in the itinerary vs 10 AM in the terms | A (6N) | yes | Quote disagrees: “Check out - 12:00 PM” |
| G9 | Check-out 12:00 PM in the itinerary vs 10 AM in the terms | B (6N-1) | yes | Quote disagrees: “Check out - 12:00 PM” |
| G9 | Check-out 12:00 PM in the itinerary vs 10 AM in the terms | C (8N) | yes | Quote disagrees: “Check out - 12:00 PM” |
| G10 | 25% cancellation charge, no refund within 20 days, visa and TCS non-refundable | A (6N) | yes | Refund risk: “Land Part - 25% Cancel Charges Before 20 Days of Travel” (+3 more places in the quote) |
| G10 | 25% cancellation charge, no refund within 20 days, visa and TCS non-refundable | B (6N-1) | yes | Refund risk: “Land Part - 25% Cancel Charges Before 20 Days of Travel” (+3 more places in the quote) |
| G10 | 25% cancellation charge, no refund within 20 days, visa and TCS non-refundable | C (8N) | yes | Refund risk: “Land Part – 25% Cancel Charges Before 20 Days of Travel” (+3 more places in the quote) |
| G11 | "or Similar" hotels | A (6N) | yes | "Or similar": “Hotel Rose Garden Shinjuku or Similar” (+2 more places in the quote) |
| G11 | "or Similar" hotels | B (6N-1) | yes | "Or similar": “Hotel Rose Garden Shinjuku or Similar” (+1 more place in the quote) |
| G11 | "or Similar" hotels | C (8N) | yes | "Or similar": “Hotel Rose Garden Shinjuku or Similar” (+2 more places in the quote) |

Found 31 of 31 expected ghost checks.

G3 (Quote C, Day 8 "Osaka City Tour" with "Pick up and drop at Hiroshima station") is found by the model's audit pass and also by a deterministic engine rule, `ruleCityMismatch`, that compares a day's title city with its pickup city. The rule has its own tests.

### Real-traveller checks

Beyond G1–G11, eleven rules (R1.1 to R1.11) look for what travellers to Japan report as surprises: meals, entry tickets, luggage on the bullet train, local taxes, insurance, cash costs, peak dates and disruption refunds. A rule fires only on wording in the quote and never states a price that is not in the quote. This table lists what fires on A, B and C and the wording each rule cites; `npm test` asserts both where each rule fires and where it stays quiet. Also in [`docs/golden-report.md`](docs/golden-report.md).

| Rule | Real-traveller check | Fires on | Source wording |
|---|---|---|---|
| R1.1 | Only breakfast is listed: lunches and dinners are not included | A (6N) | “Breakfast at Hotel” |
| R1.1 | Only breakfast is listed: lunches and dinners are not included | B (6N-1) | “Breakfast at Hotel” |
| R1.1 | Only breakfast is listed: lunches and dinners are not included | C (8N) | “Breakfast at Hotel” |
| R1.2 | Attraction named without "tickets included": entry tickets may be extra | C (8N) | “Tokyo DisneySea” |
| R1.2 | Attraction named without "tickets included": entry tickets may be extra | C (8N) | “Mt Fuji Day Tour” |
| R1.2 | Attraction named without "tickets included": entry tickets may be extra | C (8N) | “Shirakawago day Tour” |
| R1.3 | Bullet-train leg with no word on luggage: large suitcases need a seat or forwarding | A (6N) | “Shinkansen pickup (Hotel → Station)” |
| R1.3 | Bullet-train leg with no word on luggage: large suitcases need a seat or forwarding | B (6N-1) | “Shinkansen pickup (Station → Hotel)” |
| R1.3 | Bullet-train leg with no word on luggage: large suitcases need a seat or forwarding | C (8N) | “Shinkansen pickup (Hotel → Station)” |
| R1.6 | Travel insurance is not included | A (6N) | “Travel Insurance” |
| R1.6 | Travel insurance is not included | B (6N-1) | “Travel Insurance” |
| R1.6 | Travel insurance is not included | C (8N) | “Travel Insurance” |
| R1.8 | Personal expenses excluded: card markup, ATM fees and cash-only places | A (6N) | “personal expenses” |
| R1.8 | Personal expenses excluded: card markup, ATM fees and cash-only places | B (6N-1) | “personal expenses” |
| R1.8 | Personal expenses excluded: card markup, ATM fees and cash-only places | C (8N) | “personal expenses” |
| R1.9 | Price may change and no date fixes the season: peak dates (merged with the price-change ghost) | A (6N) | “The package Price is subject to change without prior notice,Above tour…” (merged into the existing price-change ghost) |
| R1.9 | Price may change and no date fixes the season: peak dates (merged with the price-change ghost) | B (6N-1) | “The package Price is subject to change without prior notice,Above tour…” (merged into the existing price-change ghost) |
| R1.9 | Price may change and no date fixes the season: peak dates (merged with the price-change ghost) | C (8N) | “The package Price is subject to change without prior notice,Above tour…” (merged into the existing price-change ghost) |
| R1.11 | No refund for unused services on days that depend on trains, ferries or ropeways | C (8N) | “No refunds for unused services due to personal reasons.” |

17 rule and quote pairs fire. Where a rule stays quiet on some or all of A, B and C, this is why (every rule has unit tests for both the firing and the quiet case):

- R1.2: A and B say "Tickets included" on every tour and attraction.
- R1.4: each quote departs from the last city it stays in.
- R1.5: all three name "city taxes" in the exclusions.
- R1.7: a priced Visa line exists, so G6 already covers it.
- R1.10: no shopping-stop wording; "Shopping Street" is a place name.
- R1.11: only C carries the "No refunds for unused services" clause.

## Edge cases we handle

New quote rules (`packages/engine/src/edge-rules.ts`, each with a positive and a negative test):
- R1.1 Only breakfast listed: lunches and dinners are not included.
- R1.2 Attraction named without "tickets included": entry tickets may be extra (one ghost per day).
- R1.3 Bullet-train leg and no word on luggage: large suitcases can need a reserved seat or forwarding.
- R1.4 Trip departs from a city it already left: the return journey is not priced.
- R1.5 Hotels listed and no word on city or accommodation tax.
- R1.6 Travel insurance is not included.
- R1.7 Visa included but what it covers is not described.
- R1.8 Personal expenses excluded: card markup, ATM fees and cash-only places.
- R1.9 Price may change and no date fixes the season: peak dates (merged into the existing price-change ghost).
- R1.10 Tour includes shopping stops.
- R1.11 "No refund for unused services" on days that depend on trains, ferries or ropeways.
- R1.12 No duplicates: a rule never repeats what G2, G6, G7 or G10 already raise, and running the rules twice gives the same ghosts.

Input robustness:
- Amounts typed in answers: `150000`, `1,50,000`, `1.5 lakh`, `1.5L`, `150k`, `₹1,50,000/-`, `Rs. 150000`, `INR 150000`, decimals to the paisa. Negative amounts and ¥ $ € are refused with a message, and nothing is converted.
- Headlines: `₹1,30,329/-`, `Rs 1,30,329 per person`, `INR 1.3 lakh pp`. The basis (per person, per couple, total) is read, and a per-couple price is never halved.
- Occupancy: 1 adult (no shared-room ghost), 2 adults sharing, 3 adults (triple sharing), and a child or infant (asks for child pricing).
- A quote with no ghosts says "No ghosts found in this quote" and still shows the ledger and a total built only from the amounts the quote states.
- Séance: a quote against itself says the two are identical. Different lengths of stay or party sizes warn that the gap is not like for like. Different currencies or bases show no difference.
- Uploads: files over 4 MB after compression, password-protected or corrupt PDFs, HEIC photos, too many pages (the first 8 are read, and it says so), documents that are not a quote, and rotated phone photos each get a plain message or pass through.
- The drafted message to the agency drops phone numbers, e-mail addresses, web addresses, ids and names found in quoted wording.

## Run locally

Node 20 or newer.

```
npm install
npm run dev          # http://localhost:5173
npm test             # engine, extraction, golden, web and MCP tests (no API calls)
npm run typecheck
npm run build
npm run preview
```

Rebuilding samples (optional, needs the original slices):
- `npm run build:samples`: anonymised sample pages, local OCR, no API calls. It refuses to write a page if a brand, URL, email or long number is still readable.
- `npx tsx scripts/build-fixtures.ts quote-c`: re-extracts a fixture with the real model. Needs `GEMINI_API_KEY` in `.env.local`; the key is never printed.

Ghost Audit power: `npm install && npm run build`, then follow [`power/ghost-audit/README.md`](power/ghost-audit/README.md). `kiro-cli chat --agent quote-auditor` runs the audit agent. `extract_quote` needs `GEMINI_API_KEY`; the other tools do not.

Pricing checks from the first prototype: `node legacy/tests.js`.

## Dependencies

- `pdfjs-dist`: renders uploaded PDFs to canvas in the browser, and pages in the MCP server.
- `tesseract.js`: finds word boxes so ghosts sit on the exact wording; also used by the sample-page script.
- `@napi-rs/canvas`: draws the neutral "Agency" blocks and renders pages in Node.
- `@modelcontextprotocol/sdk`: the MCP server and its in-process test client.
- `dotenv`: loads `.env.local` for the fixture script.
- `zod`: validates the model's JSON.
- `@fontsource-variable/fraunces`, `@fontsource/ibm-plex-mono`: self-hosted OFL fonts, no runtime CDN (Fraunces for the landing headline, Plex Mono for small labels).
- Satoshi (not an npm package): the UI font, one variable woff2 in `apps/web/public/fonts/satoshi` with its ITF Free Font License, downloaded from [Fontshare](https://www.fontshare.com/fonts/satoshi).
- Dev: `@types/node`, `@vercel/node`, `vitest`, `fast-check`, `typescript`.

## Deploy

One Vercel project serves the web app (`apps/web/dist`, built by the root `npm run build`) and the function `api/extract.ts` at `/api/extract` (Node 20+, `maxDuration` 60 s). Import the repo with the root as the project directory; `vercel.json` sets the rest.

Environment variables (Production):
- `GEMINI_API_KEY`: the Gemini key. If it is missing, `/api/extract` returns `fallback: true` and the UI uses the sample.
- `EXTRACT_DAILY_CAP`: most live extraction requests per UTC day (default `200`). One upload is sent as 2 to 3 batch requests of JPEG slices, each under 3.5 MB, and each batch counts once. Beyond it the API returns `fallback: true` with a friendly message. Also in place: 20 requests per minute per IP and a 4 MB body limit. The counters live in function memory, so they are per warm instance and approximate. Set a budget alert on the Gemini key as the hard limit.

## Licence

MIT. See [LICENSE](LICENSE). The sample quotes are anonymised: no agency names, logos, phone numbers, staff or traveller names.
