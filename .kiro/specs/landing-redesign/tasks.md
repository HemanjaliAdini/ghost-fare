# Landing redesign: tasks

- [x] 1. Add `@fontsource-variable/inter` (apps/web) and list it in the README dependencies.
- [x] 2. `lib/particles.ts`: `insideGhost`, `sampleMask`, `particleCap`, `stepParticle`, with `particles.test.ts`.
- [x] 3. `lib/story.ts`: `storyLineState`, `activeStep`, with `story.test.ts`.
- [x] 4. `lib/hero.ts`: canvas controller (DPR, caps, pointer scatter, pause rules, reduced motion, cleanup).
- [x] 5. `lib/dom.ts`: shared `wordmark()`.
- [x] 6. `lib/landing.ts`: nav, hero, story, how it works, samples, upload, Kiro facts, footer.
- [x] 7. `vite.config.ts` + `env.d.ts`: optional `__TESTS_PASSING__` constant.
- [x] 8. `styles.css`: new tokens and fonts, pills, labels, desaturated parchment, remove old landing block and lantern.
- [x] 9. `landing.css`: all landing styles, responsive to 360px, reduced-motion rules.
- [x] 10. `main.ts`: delegate `renderLanding`, cleanup between views, wordmark in the app bar, remove lantern code.
- [x] 11. `index.html`: theme colour and atmosphere markup updated.
- [x] 12. Update `css.test.ts` for the new decorative layers.
- [x] 13. Run `npm test`, `npm run typecheck`, `npm run build`.
- [x] 14. Tick tasks and summarise, including anything skipped.
