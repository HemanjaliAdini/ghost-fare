# Workspace redesign: tasks

- [x] 1. Download Satoshi from Fontshare into `apps/web/public/fonts/satoshi` (variable woff2 and `LICENSE-FFL.txt`).
- [x] 2. Replace `styles.css` with the SHERPA token set, Satoshi `@font-face`, buttons, pills, cards. No parchment, stamps, candles, torn edges, grain or fog (R1, R6.1).
- [x] 3. Remove the `.atmos` block from `index.html`; update `theme-color`. Remove Inter and Newsreader imports.
- [x] 4. Scan workspace in `main.ts`: topbar, rail, stage with overlays (legend, chip, filter, alerts, actions, zoom), right panel with True total / Ghost / Message tabs, resize handle (R2, R6.2–6.6).
- [x] 5. Alerts stack with 6 s auto-dismiss and `aria-live="polite"` (R6.3).
- [x] 6. Mobile layout: bottom sheets and Ghosts · Quote · Total bar (R6.8).
- [x] 7. Séance: topbar, stat cards, summary card, day grid, message drawer (R3).
- [x] 8. Landing: grey scale, Satoshi, pills instead of stamps (R4).
- [x] 9. Remove `candleRow` from `dom.ts`.
- [x] 10. Update `css.test.ts` for the new classes and add checks for fonts, licence and removed decoration.
- [x] 11. README: Satoshi credit, dependency list.
- [x] 12. `npm test`, `npm run typecheck`, `npm run build`.
- [ ] 13. Manual browser pass at 1280×720 and 360px (cannot be run from the CLI; listed for the owner).
