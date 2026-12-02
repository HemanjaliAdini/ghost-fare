# Tasks: pricing engine

Each task is linked to the requirement(s) it satisfies. Tick the checkbox when done.

---

## Setup

- [x] T1. Create npm workspaces root `package.json` with `workspaces: ["packages/*", "apps/*", "api/*"]` · _tech.md_
- [x] T2. Add root `tsconfig.json` (strict, Node 20, composite references) · _tech.md_
- [x] T3. Add root `vitest.config.ts` with fast-check as a dependency · _tech.md_
- [x] T4. Create `packages/engine/package.json`, `packages/engine/tsconfig.json` · _tech.md_
- [x] T5. Move `index.html`, `app.js`, `tests.js` to `legacy/` unchanged · _tech.md_

---

## Types

- [x] T6. Write `packages/engine/src/types.ts` — `ComponentState`, `QuoteComponent`, `Ghost`, `GhostCategory`, `GhostStatus`, `OccupancyInfo`, `QuoteInput`, `TotalResult`, `CompareResult` · _R1, R2, R3, R4, R5_

---

## Money (R6)

- [x] T7. Implement `src/money.ts` — `parsePaise(input: string): number` · _R6.1_
- [x] T8. Implement `src/money.ts` — `formatINR(paise: number): string` with Indian digit grouping · _R6.1_
- [x] T9. Unit test `money.test.ts` — round-trip, grouping spot-checks, error cases · _R6.1, P7_

---

## Components (R1, R3)

- [x] T10. Implement `src/component.ts` — `resolveComponents` de-duplication · _R3.1_
- [x] T11. Implement `src/component.ts` — `resolveComponents` contradiction detection → `unknown` + ghost · _R3.2_
- [x] T12. Unit test `component.test.ts` — de-dup, contradiction, type guards · _R3.1, R3.2_

---

## Ghost model (R2, R3, R4)

- [x] T13. Implement `src/ghost.ts` — `makeGhost`, `resolveGhost` · _R2, R3, R4_

---

## Quote / total (R1, R2, R4)

- [x] T14. Implement `src/quote.ts` — `buildTotal` steps 1–6 as designed · _R1, R2, R3, R4_
- [x] T15. Implement `src/quote.ts` — `applyConfirmedSoloRate` (replacement, not addition) · _R2.3, R2.4_
- [x] T16. Unit test `quote.test.ts` — unknown → pending, occupancy ghost, TCS separation, tax-treatment ghost, confirmed solo rate replaces · _R1, R2, R4_

---

## Comparison (R5)

- [x] T17. Implement `src/compare.ts` — `compareOffers` ranking and not-comparable paths · _R5.1, R5.2_
- [x] T18. Implement `src/compare.ts` — break-even calculation · _R5.3_
- [x] T19. Unit test `compare.test.ts` — cheaper, tie, pending blocks ranking, mismatched components, break-even · _R5.1, R5.2, R5.3_

---

## Property-based tests (P1–P7)

- [x] T20. P1 — unknown input → pending total · _R1.1, R1.2_
- [x] T21. P2 — shared price never divided to get solo · _R2.2_
- [x] T22. P3 — `applyConfirmedSoloRate` never increases component count · _R2.3_
- [x] T23. P4 — duplicate visa lines counted once · _R3.1_
- [x] T24. P5 — `compareOffers` never ranks when pending · _R5.2_
- [x] T25. P6 — `compareOffers(a, a)` is always tie · _R5.1_
- [x] T26. P7 — `formatINR`/`parsePaise` round-trip · _R6.1_

---

## Public API & packaging

- [x] T27. Write `src/index.ts` re-exporting public API · _tech.md_
- [x] T28. Run `npm test` from workspace root; all tests pass · _tech.md_

---

## Housekeeping

- [x] T29. Add `LICENSE` (MIT, copyright 2026 Hemanjali Adini) · _tech.md_
- [x] T30. Add `.gitignore` (node_modules, .env*, .vercel; never .kiro) · _tech.md_
