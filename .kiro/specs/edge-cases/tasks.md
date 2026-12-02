# Edge cases: tasks

## R1. New quote rules
- [x] 1. Add optional `rule` to `Ghost` and `makeGhost`; extend `ExtractionResultShape` with optional `terms.cancellation` and `header.duration`.
- [x] 2. Implement R1.1 to R1.11 in `packages/engine/src/edge-rules.ts`, each with a narrow source wording and no amounts of its own.
- [x] 3. Wire the rules into `applyRules`; add the strict de-duplication path and the R1.9 merge in `buildGhosts`.
- [x] 4. Tests: a positive and a negative case for every rule, plus the real quotes A, B and C.
- [x] 5. Tests: de-duplication against G2, G6, G7, G10; idempotence; no two ghosts share category and wording; no edge ghost states an amount that is not in the quote.

## R2. Input robustness
- [x] 6. `parseAmount` and `formatINRExact` in `money.ts`; `parseRupees` wraps it. Unit and property tests.
- [x] 7. `parseHeadline` in `headline.ts` (per person, per couple, total); `parseHeadlinePaise` delegates. Tests.
- [x] 8. `parseOccupancy` in `occupancy.ts`; `ruleOccupancy` for 1, 2 and 3 adults, child and infant. Tests.
- [x] 9. Zero-ghost session: seed one-traveller components from the quote; scan view shows "No ghosts found in this quote" with the ledger. Tests.
- [x] 10. Séance: `identical`, `likeForLike`, `warnings`, currency refusal; render in the web view and MCP output. Tests.
- [x] 11. Upload messages: `upload-messages.ts`, wire into `upload.ts` and `main.ts`; friendlier size text in `api/extract.ts`. Tests for each message path.
- [x] 12. Privacy: `scrubPersonal`, applied in `buildAskMessage`. Tests, including a property test.

## R3. Reporting
- [x] 13. `REAL_TRAVELLER` expectations and `edgeFindings` in `packages/golden-tests`; golden test.
- [x] 14. Second table in `scripts/golden-report.ts`; rebuild `docs/golden-report.md` with the script.
- [x] 15. README: "Real-traveller checks" table in the accuracy section and an "Edge cases we handle" section.

## Done when
- [x] 16. `npm test`, `npm run typecheck`, `npm run build` and `npm run test:summary` pass.
