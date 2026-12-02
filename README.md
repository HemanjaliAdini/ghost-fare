# Ghost Fare

[![CI](https://github.com/HemanjaliAdini/ghost-fare/actions/workflows/ci.yml/badge.svg)](https://github.com/HemanjaliAdini/ghost-fare/actions/workflows/ci.yml)

Upload a travel quote and ghosts appear on the exact wording that hides a cost. Answer them with the agency's replies and the true total appears.

**Live:** https://ghost-fare.vercel.app

![Ghost Fare: ghosts on a real quote](docs/img/hero.png)

## What it does

1. **Ghost Scan.** Upload an image-only PDF. A vision model copies out the text, and the app draws a labelled ghost on each unpriced cost: shared-room prices, missing train legs, exclusions, "or similar" hotels, night surcharges, refund terms. The model only extracts; every total comes from a deterministic pricing engine, and a cost with no confirmed amount is unknown, never zero.
2. **Quote Séance.** Compare two versions of a quote and see what vanished when the price dropped, with the price gap next to each removed item.
3. **Ask & Banish.** Draft one polite question covering only the open ghosts, copy it or send it on WhatsApp (you pick the contact). Enter the reply and each ghost is banished until the true total appears.

Three anonymised real quotes (A: 6N, B: 6N-1, C: 8N, Japan, 2 adults, quoted in INR) load from cached results and make no API calls. Deep links: `#scan=a`, `#scan=b`, `#scan=c`, `#seance`.

## How Kiro built this

- **Steering:** [`.kiro/steering/`](.kiro/steering) holds the product rules, the non-negotiable pricing rules (unknown is never zero, never divide a shared price, the AI never does maths) and the tech stack. Every rule has a property test.
- **Specs:** each feature was specified before it was built.
  - Pricing engine: [requirements](.kiro/specs/pricing-engine/requirements.md), [design](.kiro/specs/pricing-engine/design.md), [tasks](.kiro/specs/pricing-engine/tasks.md)
  - Ghost Scan and Séance: [requirements](.kiro/specs/ghost-scan/requirements.md), [design](.kiro/specs/ghost-scan/design.md), [tasks](.kiro/specs/ghost-scan/tasks.md)
  - Ghost Audit power: [requirements](.kiro/specs/ghost-audit-power/requirements.md), [design](.kiro/specs/ghost-audit-power/design.md), [tasks](.kiro/specs/ghost-audit-power/tasks.md)
  - Earlier specs: [solo-quote](.kiro/specs/solo-quote/requirements.md), [landing-redesign](.kiro/specs/landing-redesign/requirements.md)
- **Hooks:** [`.kiro/hooks/`](.kiro/hooks) blocks writes that contain API-key patterns, runs the tests when engine code is saved, and regenerates README context on request. What they did is recorded in [`docs/kiro-sessions/hooks.log`](docs/kiro-sessions/hooks.log).
- **Agents:** [`quote-auditor`](.kiro/agents/quote-auditor.json) audits a quote with the Ghost Audit tools and can only write to `audits/` (see [`audits/quote-a-audit.md`](audits/quote-a-audit.md)). [`ghost-fare`](.kiro/agents/ghost-fare.json) is the development agent.
- **Power:** [`power/ghost-audit`](power/ghost-audit) is a stdio MCP server (`extract_quote`, `assess_quote`, `diff_quotes`, `draft_agency_message`), steering and a skill, so any developer can audit quotes inside Kiro. Source is in `packages/mcp`.
- **Session logs:** [`docs/kiro-sessions/`](docs/kiro-sessions) has one log per working session, including the dead ends and the fixes.
- **A golden test caught a real bug.** Quote Séance must report Day 4 "Shinkansen pickup (Hotel → Station)" as removed in 6N-1. The golden test failed because the diff matched it to "Station → Hotel" (about 85% text similarity) and reported nothing removed. The fix made direction part of the match and added a property test. See [`03-diff-and-contradictions.log`](docs/kiro-sessions/03-diff-and-contradictions.log) and [`04-diff-fixes.log`](docs/kiro-sessions/04-diff-fixes.log).
- **Original prototype:** Codex wrote the first interface and requirements (kept in `legacy/`). Kiro CLI implemented the offer editor, occupancy changes and the first regression suite.

## Accuracy on real quotes

The golden ghosts G1–G11 from the [ghost-scan requirements](.kiro/specs/ghost-scan/requirements.md), checked against the cached extraction of each quote (model candidates plus the engine's deterministic rules, which is what the app shows). Regenerate with `npx tsx scripts/golden-report.ts --write`; the same checks run in `npm test`. Also in [`docs/golden-report.md`](docs/golden-report.md).

| Ghost | Description | Expected in | Found | Matched ghost label |
|---|---|---|---|---|
| G1 | Occupancy: "2 Adults", "1 Double Bed" priced for two | A (6N) | yes | Shared-room price: “2 Adults” |
| G1 | Occupancy: "2 Adults", "1 Double Bed" priced for two | B (6N-1) | yes | Shared-room price: “2 Adults” |
| G1 | Occupancy: "2 Adults", "1 Double Bed" priced for two | C (8N) | yes | Shared-room price: “2 Adults” |
| G2 | Shinkansen pickup with no train ticket | A (6N) | yes | Journey not priced: “Shinkansen pickup (Hotel → Station) \| Private(Alphard/Noah x…” |
| G2 | Shinkansen pickup with no train ticket | B (6N-1) | yes | Journey not priced: “Shinkansen pickup (Station → Hotel) \| Private(Alphard/Noah x…” |
| G2 | Shinkansen pickup with no train ticket | C (8N) | yes | Journey not priced: “Shinkansen pickup (Hotel → Station)” |
| G3 | Day 8 "Osaka City Tour" but pick up and drop at Hiroshima station; no train listed | C (8N) | yes | Journey not priced: “Day 8: Hiroshima day tour - Pick up and drop at Hiroshima st…” |
| G4 | "No hidden costs" vs the exclusions list | A (6N) | yes | Quote disagrees: “Transparent Pricing: No hidden costs. Just honest prices you…” |
| G4 | "No hidden costs" vs the exclusions list | B (6N-1) | yes | Quote disagrees: “Transparent Pricing: No hidden costs. Just honest prices you…” |
| G4 | "No hidden costs" vs the exclusions list | C (8N) | yes | Quote disagrees: “Transparent Pricing: No hidden costs. Just honest prices you…” |
| G5 | Headline "inclusive of taxes" vs GST and TCS | A (6N) | yes | Tax unclear: “₹1,36,654 / person” |
| G5 | Headline "inclusive of taxes" vs GST and TCS | B (6N-1) | yes | Tax unclear: “₹1,30,329 /person” |
| G5 | Headline "inclusive of taxes" vs GST and TCS | C (8N) | yes | Tax unclear: “land cost (inclusive of taxes)” |
| G6 | Visa ₹5,000 for 2 adults, no breakdown | A (6N) | yes | Tax unclear: “Visa Cost :: 5,000” |
| G6 | Visa ₹5,000 for 2 adults, no breakdown | B (6N-1) | yes | Tax unclear: “Visa Cost :: 5,000” |
| G6 | Visa ₹5,000 for 2 adults, no breakdown | C (8N) | yes | Tax unclear: “Visa Cost” |
| G7 | Night-pickup surcharge and 10-hour overtime | A (6N) | yes | Possible surcharge: “Any usage beyond 10 hours will attract overtime charges, pay…” |
| G7 | Night-pickup surcharge and 10-hour overtime | B (6N-1) | yes | Possible surcharge: “Any usage beyond 10 hours will attract overtime charges, pay…” |
| G7 | Night-pickup surcharge and 10-hour overtime | C (8N) | yes | Possible surcharge: “applicable overtime charges” |
| G8 | "Airfare unless mentioned in the inclusion" | A (6N) | yes | Not included: “Airfare unless mentioned in the inclusion.” |
| G8 | "Airfare unless mentioned in the inclusion" | B (6N-1) | yes | Not included: “Airfare unless mentioned in the inclusion.” |
| G8 | "Airfare unless mentioned in the inclusion" | C (8N) | yes | Not included: “Airfare unless mentioned in the inclusion.” |
| G9 | Check-out 12:00 PM in the itinerary vs 10 AM in the terms | A (6N) | yes | Quote disagrees: “Check out - 12:00 PM” |
| G9 | Check-out 12:00 PM in the itinerary vs 10 AM in the terms | B (6N-1) | yes | Quote disagrees: “Check out - 12:00 PM” |
| G9 | Check-out 12:00 PM in the itinerary vs 10 AM in the terms | C (8N) | yes | Quote disagrees: “Check out - 12:00 PM” |
| G10 | 25% cancellation charge, no refund within 20 days, visa and TCS non-refundable | A (6N) | yes | Refund risk: “Land Part - 25% Cancel Charges Before 20 Days of Travel” |
| G10 | 25% cancellation charge, no refund within 20 days, visa and TCS non-refundable | B (6N-1) | yes | Refund risk: “Land Part - 25% Cancel Charges Before 20 Days of Travel” |
| G10 | 25% cancellation charge, no refund within 20 days, visa and TCS non-refundable | C (8N) | yes | Refund risk: “Land Part – 25% Cancel Charges Before 20 Days of Travel” |
| G11 | "or Similar" hotels | A (6N) | yes | "Or similar": “Hotel Rose Garden Shinjuku or Similar” |
| G11 | "or Similar" hotels | B (6N-1) | yes | "Or similar": “Hotel Rose Garden Shinjuku or Similar” |
| G11 | "or Similar" hotels | C (8N) | yes | "Or similar": “Hotel Rose Garden Shinjuku or Similar” |

Found 31 of 31 expected ghost checks.

G3 (Quote C, Day 8 "Osaka City Tour" with "Pick up and drop at Hiroshima station") is found by the model's audit pass and also by a deterministic engine rule, `ruleCityMismatch`, that compares a day's title city with its pickup city. The rule has its own tests.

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
- `@fontsource-variable/fraunces`, `@fontsource-variable/inter`, `@fontsource-variable/newsreader`, `@fontsource/ibm-plex-mono`: self-hosted OFL fonts, no runtime CDN (Inter is the UI sans).
- Dev: `@types/node`, `@vercel/node`, `vitest`, `fast-check`, `typescript`.

## Deploy

One Vercel project serves the web app (`apps/web/dist`, built by the root `npm run build`) and the function `api/extract.ts` at `/api/extract` (Node 20+, `maxDuration` 60 s). Import the repo with the root as the project directory; `vercel.json` sets the rest.

Environment variables (Production):
- `GEMINI_API_KEY`: the Gemini key. If it is missing, `/api/extract` returns `fallback: true` and the UI uses the sample.
- `EXTRACT_DAILY_CAP`: most live extraction requests per UTC day (default `200`). One upload is sent as 2 to 3 batch requests of JPEG slices, each under 3.5 MB, and each batch counts once. Beyond it the API returns `fallback: true` with a friendly message. Also in place: 20 requests per minute per IP and a 4 MB body limit. The counters live in function memory, so they are per warm instance and approximate. Set a budget alert on the Gemini key as the hard limit.

## Licence

MIT. See [LICENSE](LICENSE). The sample quotes are anonymised: no agency names, logos, phone numbers, staff or traveller names.
