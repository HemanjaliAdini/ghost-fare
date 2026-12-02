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

# Round 2

- [x] 13. Dependencies: `@fontsource/creepster` and `@fontsource/special-elite` in `apps/web`, imported in `main.ts`; README dependency list (R13.2).
- [x] 14. `lib/settings.ts` + `settings.test.ts`: persisted Gentle and Sound flags with corrupt-storage fallback, `resolveEffects` (R10.2, R11.1, R13.5).
- [x] 15. `motion.ts`: `setGentle`, so `reducedMotion()` is true in Gentle mode (R11.1, R11.2).
- [x] 16. `lib/lantern.ts` + `lantern.test.ts`: sweep timing, rise delays, property tests (R9.2, R9.3).
- [x] 17. `lib/sound.ts` + `sound.test.ts`: recipes, captions, injected audio context, hum start and stop (R10.1).
- [x] 18. Lantern UI (R9): dim layer per page, toggle, pointer and focus tracking, one-time skippable sweep, rises tied to the sweep.
- [x] 19. Sound UI (R10): speaker toggle in the top bar, triggers (breath, hum, chime, chord), caption toasts.
- [x] 20. Gentle mode UI (R11): toggle in the top bar, `body.gentle` styles, Sound disabled and Lantern hidden under Gentle.
- [x] 21. In-world copy (R12): `WORLD_LINES`, scanning line, at-peace line and chip, séance "Nothing vanished" line.
- [x] 22. Backdrop (R13.1, R13.4): markup in `index.html`, CSS scene, glassy panels at desktop widths, violet accent.
- [x] 23. Type and labels (R13.2, R13.3): Creepster and Special Elite on the listed selectors only, numbered mono section labels, bracket status chips.
- [x] 24. `haunting-css.test.ts` additions for Round 2 (R9 to R13).
- [x] 25. README design section: two or three sentences for Round 2.
- [x] 26. `npm test`, `npm run typecheck`, `npm run build`; golden coverage 31 of 31.
