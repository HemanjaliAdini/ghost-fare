---
inclusion: always
---

# Pricing rules (non-negotiable)

These rules protect the traveller from a wrong total. Any code that computes money must obey them, and each must have a property-based test.

1. **Unknown is never zero.** A cost with no confirmed amount is `unknown`, not `0`. If any required component is unknown, the total is `pending`, never a number.
2. **Explicit zero is allowed only when confirmed.** A component becomes `0` only when the quote or the agency explicitly says it is included.
3. **Never divide a shared price.** A price "per person on twin/double sharing" is not a solo price. Do not halve, divide or scale it. The solo price stays `unknown` until the agency confirms it.
4. **Count each component once.** Visa, taxes, transfers and tickets are each counted exactly once, even if they appear in several places.
5. **Replacement, not addition.** A confirmed solo land rate replaces the shared land rate. It is never added to it.
6. **Compare like with like.** Two offers may only be ranked when both totals are complete and cover the same set of components. Otherwise show what is missing on each side.
7. **Refundable is not free.** TCS (Tax Collected at Source) is shown separately as "recoverable when you file your income tax return", not removed from the total.
8. **Money is integer paise.** Store INR as integer paise. Format for display only (Indian grouping, e.g. ₹1,30,329).
9. **The AI never does maths.** The vision model only extracts text, amounts as written, and candidate ghosts. All totals come from the deterministic pricing engine.

# Ghost categories
- `occupancy`: price assumes more than one traveller or a shared room ("2 Adults", "twin sharing", "Double Bed").
- `missing-leg`: a journey is implied but not priced (station pickup but no train ticket; a tour that starts in another city).
- `excluded`: listed under exclusions or "not mentioned = not included" (flights, meals, insurance, city tax, tips).
- `vague-substitute`: "or similar", "subject to availability".
- `conditional-charge`: a surcharge triggered by time or usage (night pickups, vehicle overtime).
- `price-volatility`: "subject to change without notice", exchange-rate or fuel clauses.
- `tax-treatment`: GST, TCS, "inclusive of taxes" claims that do not add up.
- `refund-risk`: cancellation and non-refundable terms.
- `contradiction`: two statements in the same quote disagree.
