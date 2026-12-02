# Edge cases and real-traveller scenarios: requirements

## Source
Traveller threads on r/desitravellers and r/SoloTravel_India (2024–2026, Indians travelling to Japan), read by the owner. Recurring surprises: Shinkansen is the biggest fixed cost (about ¥14,000 one way Tokyo–Kyoto per person); oversized luggage on the Shinkansen needs a reserved seat or there is a penalty; luggage forwarding (Takkyubin/Yamato) makes multi-city trips manageable; only breakfast is usually included, so other meals are extra; attraction tickets (Shibuya Sky, teamLab, USJ Express Pass up to about ₹30,000) are extra; temples, buses and small restaurants are cash-only and ATM withdrawals carry fees; the visa needs a personal VFS visit and documents; travel insurance is separate; peak seasons (cherry blossom, autumn colours, New Year) raise prices; group tours add shop visits; tours that backtrack (Tokyo → Osaka → Tokyo) pay for an extra Shinkansen; and unused services are not refunded when trains are disrupted.

## Principles (unchanged from steering)
- A ghost needs evidence in the quote (the wording that triggers it, or a clear absence given what is present). No evidence, no ghost.
- Never invent a price. Ghosts may describe a cost and ask a question; they never state an amount that is not in the quote. Unknown is never zero.
- Each rule is deterministic, in `packages/engine`, has a unit test with a positive and a negative case, and is listed in the golden report if it fires on the sample quotes.

## R1. New quote rules (Japan/India package context, generic where possible)
1.1 **Meals beyond breakfast**: the itinerary lists only breakfast (or "meals as per itinerary" with only breakfast items) → ghost "Lunches and dinners are not included", category cost-not-priced, question asks which meals are included.
1.2 **Attraction tickets**: an activity is named (tour, sky deck, museum, park, theme park) without "tickets included" or "entry included" → ghost per activity group "Entry tickets may be extra". Do not fire when the item says tickets are included.
1.3 **Oversized luggage on the bullet train**: a Shinkansen/bullet-train leg (or a pickup to a Shinkansen station) is present and nothing mentions luggage handling or forwarding → ghost "Large suitcases need a reserved luggage seat on the bullet train, or forwarding", question asks whether the agency arranges luggage forwarding.
1.4 **Backtracking**: the itinerary visits a city, moves away, and returns to the same city to depart (e.g. Tokyo → Osaka → Tokyo) while the departure city differs from the last stay or a return intercity transfer is implied → ghost "Return journey between cities is not priced".
1.5 **City or accommodation tax**: hotels are listed and the quote does not mention city, accommodation or hotel tax → ghost "Local accommodation tax may be charged at check-in" (condition category).
1.6 **Travel insurance**: insurance is not mentioned or is in the exclusions → ghost "Travel insurance is not included".
1.7 **Visa process costs**: visa is included as a fee but the quote does not mention the application centre service charge, documents or the personal visit → ghost asking what the visa amount covers. (Do not state official fees as fact.)
1.8 **Cash and card costs**: the quote mentions payments, forex or "personal expenses" exclusions → condition ghost "Card markup, ATM fees and cash-only places are not covered". Fire at most once.
1.9 **Seasonal pricing**: the travel date is undecided or the quote says prices may change, and nothing fixes the season → ghost "This price may not hold for peak dates (cherry blossom, autumn, New Year)". Merge with the existing price-volatility ghost if one exists; never duplicate.
1.10 **Shop visits on group tours**: wording like "shopping stop", "shop visit", "souvenir stop" in a tour item → condition ghost "Tour includes shopping stops".
1.11 **Disruption refunds**: "no refund for unused services" together with transport-dependent days → condition ghost "If trains are disrupted, missed activities are not refunded".
1.12 **Deduplication**: the new rules must not create a second ghost for something an existing rule already covers (for example G2 Shinkansen ticket, G7 surcharge, G10 cancellation). Add a test that applying all rules twice yields the same ghosts (idempotent) and that no two ghosts share the same source wording and category.

## R2. Input robustness
2.1 **Amount parsing in answers** accepts: "150000", "1,50,000", "1.5 lakh", "1.5L", "150k", "₹1,50,000/-", "Rs. 150000", "INR 150000". It rejects negative amounts and text with a different currency symbol (¥, $, €) with a clear message (never converts). Decimals are allowed to the paisa. Property tests: parse(format(x)) == x for any valid paise; garbage never parses to 0.
2.2 **Headline parsing** handles "₹1,30,329/-", "Rs 1,30,329 per person", "INR 1.3 lakh pp", and per-couple/total wording (marks per-person vs per-couple vs total; per-couple is never halved).
2.3 **Occupancy variants**: 1 adult (no shared-room ghost), 2 adults sharing (current), 3 adults (triple sharing), adults plus child or infant (ghost asks for child pricing). Tests for each.
2.4 **Zero-ghost quote**: if the rules and the model find nothing, the scan view says "No ghosts found in this quote" with the total computed from the quoted amounts (still pending if any required component is unknown). No crash and no empty ledger.
2.5 **Séance edge cases**: comparing a quote with itself says "These two quotes are identical"; quotes with different durations (6N vs 8N) or traveller counts show a clear warning that the price difference is not like-for-like (compare like with like rule); quotes in different currencies refuse to compute a difference.
2.6 **Upload edge cases** (client and API): file over 4 MB after compression → friendly message with a size hint; password-protected or corrupt PDF → friendly message; HEIC images → "please export as JPG or PDF" if the browser cannot decode them; more pages than the cap → read the first N and say so; a non-quote document (no prices found) → "This doesn't look like a travel quote"; rotated/skewed phone photos are passed through (no crash). Unit tests for each message path.
2.7 **Privacy**: the agency message draft never includes phone numbers, emails or the traveller's personal data from the quote.

## R3. Reporting
3.1 Update `docs/golden-report.md` and the README accuracy section: keep the 31/31 table, and add a second table "Real-traveller checks" listing which new rules fire on quotes A, B and C with their source wording.
3.2 Add a short section to README "Edge cases we handle" listing R1 and R2 items in one line each.

## Acceptance
- All existing tests stay green; new rules each have positive and negative tests; property tests for parsing and idempotency.
- No rule states a price that is not in the quote.
- `npm test`, `npm run typecheck`, `npm run build` pass.
