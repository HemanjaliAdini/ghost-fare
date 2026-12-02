# Haunting pass: tasks

- [x] 1. `lib/haunting.ts`: `EFFECT_MS`, `effectMs`, `riseSchedule`, `OnceGuard`, `wispCount`, `wispSpecs`, `materialiseTiming`, `totalPhase`, `driftDirection` (R2.2, R2.3, R4, R5, R6.2, R8.1).
- [x] 2. `haunting.test.ts`: unit tests and the property test that the stagger never exceeds 1.5 s for any ghost count (R8.1).
- [x] 3. Glyph (R1): glyph inside the queue card's status dot, hollow state in CSS for answered queue cards, markers and pins, banished marker keeps its glyph.
- [x] 4. Rise (R2): `summon()` and late OCR placement use `riseSchedule` and `Scan.risen`; new `float-up` keyframes; the old `bloom` replaced by a halo fade-in.
- [x] 5. Haunted wording (R3): halo pseudo-element with breathing opacity, brighter when selected, shiver on select, fade on banish; replace the outline `ping`.
- [x] 6. Banishing (R4): status tracking in `refreshGhostStates`, wisps, "Banished" mark on queue cards, materialising total row with delayed count-up.
- [x] 7. Pending total (R5): `ghostly` flicker on the pending figure, `solidify` on the pending to complete change.
- [x] 8. Séance (R6): spirit glyph and fade on vanished lines (hover and focus restore), drift arrow on moved lines, headline flicker.
- [x] 9. Atmosphere (R7): edge mist on the stage, `emptyGhost()` in the three empty states.
- [x] 10. `haunting-css.test.ts`: allowed animated properties, reduced-motion block, final-state base rules, contrast limits, mist limits (R8.2).
- [x] 11. README design section: two or three sentences (R8.3).
- [x] 12. `npm test`, `npm run typecheck`, `npm run build`; golden coverage 31 of 31.
