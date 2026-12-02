# Polish and preferences: requirements

## R1. Merge duplicate ghosts
1.1 Ghosts with the same category and the same underlying question merge into one ghost with several sources (an evidence list). The topic is the price component (land, tickets, airfare, ...), else the edge-case rule (R1.2 across days), else the category's single generic question (hotels "or similar", refund terms, price may change, charges, exclusions).
1.2 Contradictions never merge unless their wording is identical.
1.3 The merged ghost keeps every source wording and its page, shows a marker on each source location (all markers select the same ghost), says "N places in the quote" in the detail, and is banished by one answer.
1.4 Every count uses merged ghosts: top bar, legend, "N ghosts disagree", golden report, MCP `assess_quote` (`ghostCount`, plus `sources` and `places` per ghost).
1.5 Golden coverage stays 31 of 31. A golden check passes if any source of a merged ghost matches.
1.6 Property tests: merging is idempotent, never loses a source, never merges across categories.

## R2. Layout
2.1 Nothing floats over the quote page. Legend and status sit in a bar above the pages, alerts in a shelf under it (the page shifts down while they show), actions and zoom in a dock below.
2.2 Alerts auto-dismiss after 6 s.

## R3. True total table
3.1 Three columns: Component (flexible), State pill, Amount (right-aligned, mono), with a gap. Header cells never run together.
3.2 Short labels ("Land package", "TCS (recoverable)"); the full label is the tooltip and is read by screen readers. The long TCS note appears once, under the table.

## R4. Your trip
4.1 Toggles: Travelling solo, Vegetarian, Big suitcases, With parents or kids, and an optional "My budget (₹)".
4.2 Toggles re-rank the queue inside each group (ghosts that matter first, marked "Matters for you"). They never hide a ghost and add no price.
4.3 Budget: with a complete total, "Within budget by ₹X" or "Over budget by ₹X" (engine, integer paise). While pending, "Budget check waits for N unknown costs".
4.4 Preferences persist in localStorage; corrupt or blocked storage falls back to defaults.

## R5. Flaky test
5.1 `edge-inputs.test.ts` "no phone number, e-mail or URL survives scrubbing" is deterministic (fixed seed) and the scrubber gap it found is fixed.
