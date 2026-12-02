# Requirements: Ghost Scan and Quote Séance

## Introduction
Ghost Scan reads a travel quote (including image-only PDFs), finds every ghost, and draws it on the exact wording on the page. Quote Séance compares two versions of a quote and shows what vanished when the price changed. Rules in `.kiro/steering/pricing-rules.md` and `product.md` apply. The vision model extracts; the engine decides and calculates.

## Requirement 1: upload and render
1. WHEN a user uploads a PDF or image, THE app SHALL render every page in the browser with pdf.js.
2. WHEN a page is taller than 2,000 px at render scale, THE app SHALL slice it into tiles with at least 100 px overlap and de-duplicate items found in the overlap.
3. THE app SHALL offer two anonymised sample quotes that load cached extraction results and make no API call.

## Requirement 2: extraction
1. THE API SHALL send tiles to the vision model and require structured JSON: header facts (travellers, room type, duration, inclusions), priced lines (label, amount as written), itinerary items (day, type, text), terms (exclusions, cancellation, surcharges), and candidate ghosts (category, exact quote text).
2. THE API SHALL never return or log the API key, and SHALL rate-limit live uploads per visitor.
3. IF the model call fails or times out, THEN THE app SHALL show the cached sample results with a clear message instead of an error page.

## Requirement 3: ghosts on the page
1. FOR each ghost, THE app SHALL locate the exact source text on the rendered page (OCR word boxes matched to the quote text) and place a ghost marker there.
2. WHEN the text cannot be located, THE app SHALL place the ghost beside the tile it came from and say so.
3. WHEN a user selects a ghost (click, tap or keyboard), THE app SHALL show: the source wording, why it matters, the question that resolves it, and an input for the agency's answer.
4. WHEN an answer is entered, THE engine SHALL recompute, and the ghost SHALL fade and its status SHALL change to `answered` or `confirmed-included`.

## Requirement 4: ask the agency
1. THE app SHALL draft one short, polite message covering only the open ghosts that affect price, ready to copy into email or WhatsApp.

## Requirement 5: Quote Séance (compare versions)
1. WHEN two versions of a quote are loaded, THE app SHALL align them by day and item and show items that were removed, added, moved to another day, or changed.
2. THE app SHALL show the price difference next to what was removed, e.g. "₹6,325 less per person: lost hotel→station car on Day 4; one paid tour day became a free day".
3. WHEN an item present in the dearer version is absent from the cheaper one, THE app SHALL raise a ghost on the cheaper version asking whether it is still included.

## Acceptance test set (real quotes, anonymised)
The four real quotes (6N, 6N-1, 7N, 8N; Japan; quoted 13 Sep 2026; 2 adults) must produce at least these ghosts. These are the golden tests for extraction + engine.

| ID | Quote | Source wording | Category | Expected behaviour |
|---|---|---|---|---|
| G1 | all | "Travelers: 2 Adults", "1 Double Bed" | occupancy | Solo land price unknown; ask for single-occupancy rate. |
| G2 | all | "Shinkansen pickup (Hotel → Station)" with no train ticket line; inclusions = "Hotels, Sightseeings, Transfers, Visa" | missing-leg | Bullet-train fare unknown; ask if Tokyo→Osaka ticket is included. |
| G3 | 8N | Day 8 "Osaka City Tour" but "Pick up and drop at Hiroshima station" | missing-leg + contradiction | Osaka↔Hiroshima return train unknown. |
| G4 | all | "Transparent Pricing: No hidden costs" vs Exclusions list | contradiction | Show the exclusions that contradict the claim. |
| G5 | all | "land cost ₹X/person (inclusive of taxes)" vs per-adult × 2 ≠ pre-tax land total | tax-treatment | Explain the headline includes GST + TCS; TCS recoverable. |
| G6 | all | "Visa Cost: 2 Adults ₹5,000" | tax-treatment / excluded | Ask what the ₹2,500 covers (consulate fee + VFS + service). |
| G7 | all | "surcharge … pickup times between 22:00–07:29", "10 hours … overtime 15,000 yen per hour" | conditional-charge | Unknown until flight times are known. |
| G8 | all | "Airfare unless mentioned in the inclusion" | excluded | Flights unknown. |
| G9 | all | Itinerary check-out 12:00 PM vs terms "Standard check-out: 10 AM" | contradiction | Ask which applies. |
| G10 | all | "25% cancel charges before 20 days … within 20 days no refund", "Visa, TCS … non-refundable" | refund-risk | Show the amount at risk per stage. |
| G11 | all | "or Similar" hotels | vague-substitute | Ask for named hotel or minimum rating. |

### Quote Séance golden test
6N (₹1,36,654/person) vs 6N-1 (₹1,30,329/person), difference ₹6,325/person:
- Removed in 6N-1: Day 4 "Shinkansen pickup (Hotel → Station) | Private".
- Moved: Tokyo City Tour from Day 2 to Day 4 (check-out and transfer day).
- Changed: Day 3 became "Leisure Day in Tokyo" (no paid activity).
- Expected ghost on 6N-1: "How do I get to the station with luggage on Day 4, after a full-day coach tour?"
