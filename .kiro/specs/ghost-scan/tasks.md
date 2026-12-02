# Tasks: Ghost Scan and Quote Séance

Each task links to the requirement(s) it satisfies. Tick the checkbox when done.
Backend tasks come first; UI tasks follow.

---

## Backend: packages/extract

- [x] T1. Create `packages/extract/package.json` and `tsconfig.json` · _tech.md_
- [x] T2. Write `src/prompt.ts` – system prompt string and JSON schema object for the vision model · _R2.1_
- [x] T3. Write `src/schema.ts` – Zod schema for `ExtractionResult` (header, pricedLines, itinerary, terms, candidateGhosts); export `validateExtraction(raw): ExtractionResult` · _R2.1_
- [x] T4. Write `src/merge.ts` – `mergeSliceResults(results: RawSliceResult[]): ExtractionResult`; de-duplicate by text similarity and day+type key; raise `contradiction` ghost for amount mismatches · _R1.2_
- [x] T5. Write `src/audit.ts` – second-pass audit prompt and `runAuditPass(text: string, existing: CandidateGhost[]): CandidateGhost[]`; covers four checklist items; de-duplicates against existing ghosts · _R2.1_
- [x] T6. Write `src/index.ts` – public API: `extractSlices(slices: string[]): Promise<ExtractionResult>` · _R2.1_
- [x] T7. Unit test `test/merge.test.ts` – overlap de-dup, contradiction on amount mismatch, day+type key collision · _R1.2_
- [x] T8. Unit test `test/schema.test.ts` – happy path with minimal fixture, missing required fields fail, extra fields rejected · _R2.1_

## Backend: packages/engine – deterministic rules

- [x] T9. Write `src/rules.ts` – five deterministic rule functions (R-TAX, R-VISA, R-FLIGHTS, R-NOSHOW, R-OCCUPANCY); each `(result: ExtractionResult) => Ghost[]` · _R3.1–R3.5_
- [x] T10. Write `test/rules.test.ts` – unit tests for each rule (happy path + miss); property test: `R-NOSHOW` never fires when exclusions list is empty · _R3.1–R3.5_
- [x] T11. Update `src/index.ts` – export `applyRules` and all rule functions · _tech.md_

## Backend: packages/engine – quote diff

- [x] T12. Write `src/diff.ts` – `diffQuotes(a, b): QuoteDiff`; alignment algorithm; `removed`, `added`, `moved`, `changed` items · _R5.1–R5.3_
- [x] T13. Write `test/diff.test.ts` – unit tests for each change kind; golden case: 6N vs 6N-1 reports `removed` on Day 4 "Shinkansen pickup" · _R5.1_
- [x] T14. Update `src/index.ts` – export `diffQuotes` · _tech.md_

## Backend: api/

- [x] T15. Create `api/package.json` and `tsconfig.json` for Vercel Node runtime · _tech.md_
- [x] T16. Write `api/extract.ts` – POST handler; request size guard ≤4.5 MB; per-IP rate limit; calls `extractSlices`; Gemini model selection with retry + fallback; returns `{fallback:true}` on failure · _R2.1, R2.2, R2.3_
- [x] T17. Add `api/tsconfig.json` as a reference in root `tsconfig.json` · _tech.md_

## Backend: scripts/

- [x] T18. Create `scripts/build-fixtures.ts` – read PDF-slice PNGs, call `extractSlices`, anonymise, write `fixtures/quote-a.json` and `fixtures/quote-b.json` · _R1.3_
- [x] T19. Run `npx tsx scripts/build-fixtures.ts` and confirm both fixture files are written · _R1.3_
- [x] T20. Verify no PII remains in fixture files (regex scan for phone numbers, real agency name, staff names) · _product.md_

## Backend: golden tests

- [x] T21. Create `packages/golden-tests/package.json` and `tsconfig.json` · _tech.md_
- [x] T22. Write `test/golden.test.ts` – load fixtures, run deterministic rules + fixture ghosts, assert G1 G2 G4 G5 G6 G7 G8 G9 G10 G11; assert diff reports removed Day 4 Shinkansen · _acceptance tests_
- [x] T23. Run `npm test` from workspace root; all pre-existing tests still pass · _tech.md_
- [x] T24. Report exactly which golden IDs pass and which miss (do not fake fixtures to force a pass) · _acceptance tests_

---

## UI: apps/web (deferred)

- [x] T25. Set up `apps/web/` with Vite + vanilla TypeScript; pdf.js dependency · _R1.1_
- [x] T26. PDF upload and render; tile slicing in browser at 2000 px; progress indicator · _R1.1, R1.2_
- [x] T27. Ghost overlay: OCR word-box matching, ghost marker placement, fallback to tile margin · _R3.1, R3.2_
- [x] T28. Ghost detail panel: source wording, reason, question, answer input · _R3.3, R3.4_
- [x] T29. "Ask the agency" draft message: covers only open price-affecting ghosts · _R4.1_
- [x] T30. Quote Séance: two-quote upload, diff display, removed-item ghost on cheaper version · _R5.1–R5.3_
- [ ] T31. Accessibility (built in; needs a manual keyboard/360px pass in a real browser) pass: text labels for all ghosts, keyboard navigation, 360 px layout, `prefers-reduced-motion` · _product.md_
- [x] T32. Sample quote loading: two anonymised quotes load from fixtures with no API call · _R1.3, R2.3_

---

## Housekeeping

- [x] T33. Add `.gitignore` exception for `docs/kiro-sessions/*.log` · _tech.md_
- [x] T34. Delete root `app.js`, `index.html`, `tests.js` (confirmed identical to `legacy/`) · _tech.md_
- [x] T35. Create `.kiro/agents/ghost-fare.json` with three hooks (test-on-save, block-api-keys, update-readme) · _tech.md_
