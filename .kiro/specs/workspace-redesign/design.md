# Workspace redesign: design

Presentation and layout only. No change to `packages/engine`, fixtures, routing, or any function in `apps/web/src/lib` except `dom.ts` (the unused `candleRow` is removed). All money and ghost logic keeps flowing through the engine.

## Decisions on conflicting requirements
- **Font.** R6.1 (Satoshi everywhere, numbers included, tabular figures) overrides R1.3 (Inter, Plex Mono for money). Money uses Satoshi with `font-variant-numeric: tabular-nums`. IBM Plex Mono is kept only for the small panel header label ("TRUE TOTAL") and the landing fact numbers. Fraunces is kept for the landing hero headline only. Inter and Newsreader imports are removed.
- **Alerts.** R6.3 (stack top-right, 6 s) overrides R2.5 (bottom-right, 5 s).
- **Draft message.** R2.6 (drawer) and R6.4 (Message tab) are the same thing: the right panel opens on its Message tab. In the Séance, which has no right panel, a fixed 380px drawer holds the same message box.
- **Top bar.** 48px (R6.6) overrides 56px (R2.1).
- **Mobile.** R6.8 (stage first, bottom sheets, 3-button bar) overrides the segmented control in R2.7.
- **Claims colour.** Markers and list dots are coloured by ghost group: costs amber, conditions teal, claims red. This is a CSS class (`grp-costs|conditions|claims`) next to the existing `tone-*` class, so `toneOf` and its tests are unchanged.

## Tokens (`styles.css :root`)
`--bg #0E1014`, `--panel #15181F`, `--card #1F232B`, `--line #2C323E`, `--muted #646A79` (borders, hover, disabled only), `--text-2 #A2A6AF`, `--text-1 #EBEBF0`, `--text-0 #C9CFDE`. Accent `--ecto #5EF0D6`. Semantic `--amber #F5B14C`, `--red #F0605D`, `--green #7FEEB7`. Radius 8px cards, 6px pills and buttons. Shadow only on `.ov` overlays, the drawer, and mobile sheets.

Satoshi: one variable file, `public/fonts/satoshi/Satoshi-Variable.woff2` (weights 300–900), plus `LICENSE-FFL.txt`, both from the Fontshare download. Fallback stack: `system-ui, sans-serif`.

## Scan layout (≥ 1100px)
```
┌ topbar 48px: wordmark · Quotes / Quote A · A B C · pills · Upload Compare Draft message ┐
├ rail 280 ┬ stage (flex 1, bg #0E1014, scrolls) ───────────────────────┬ panel 380 ┤
│ ghost    │  legend (TL)                      status chip + filter (TR)│ header 40 │
│ queue    │          pages centred, zoomable        alerts stack (TR)  │ tabs      │
│          │  [Draft message][Hold a séance] (BL)          zoom (BR)    │ cards     │
└──────────┴────────────────────────────────────────────────────────────┴───────────┘
```
DOM: `div.ws[data-pane]` > `header.topbar`, `div.ws-body` > `aside.rail#index-panel`, `div.stage-wrap` > (`div.stage` scroller, overlays `.ov-*`), `aside.rpanel` > (`.rp-resize` handle, `.rp-head`, `.rp-tabs`, `#total-panel`, `#ghost-panel`, `#ask-panel`). `nav.mobbar` for narrow screens.

- **Stage.** Scroll container holds `#pages`. Page width is `calc(825px * var(--zoom))`. Buttons: zoom in, zoom out, fit width (40px squares, stacked, bottom-right). Default zoom is fit width, capped at 1. Markers are positioned in percent, so they scale with the page. Overlays are `pointer-events: auto` only on their controls; the wrappers are `pointer-events: none`.
- **Filter.** All · Open · Answered sets `scan.filter` and hides non-matching markers and pins with `.is-filtered`. The rail is not filtered.
- **Right panel.** Width in `--rp-w`, clamped 320–520. The handle is `role="separator"` with `tabindex="0"`; drag and Left/Right arrows resize. Tabs are `role="tablist"` with arrow-key movement. Selecting a ghost switches to the Ghost tab; "Draft message" switches to Message; the Close button on the Ghost tab returns to True total.
- **Rail.** Buttons in three groups. Up/Down move focus between rows, Enter activates. Selected row: `aria-current="true"` and a teal left border.
- **Alerts.** `div#alerts[aria-live=polite]`, newest first, max 4, each removed after 6 s (fade is a CSS transition, so reduced motion shows an instant removal). Triggers: ghost banished, true total ready, claim contradicted (once, after the summon), costs not priced (once, after the summon), upload progress/errors.
- **Upload from the top bar.** A visually-hidden file input (`.file-input`) is triggered by the Upload button. `handleUpload` writes status to a `<p>` inside an alert card. A MutationObserver extends the card's life on each change.
- **Mobile (< 1100px).** `.ws` becomes one column. The stage fills the screen. `.rail` and `.rpanel` are fixed bottom sheets (60vh) shown by `data-pane="ghosts" | "panel"`. The `mobbar` has Ghosts · Quote · Total. Selecting a ghost or pressing Draft message opens the panel sheet. Legend collapses to a single row; the filter and alerts shrink to 100% - 24px wide. No horizontal overflow at 360px.

## Séance layout
Same topbar ("Séance · Quote A vs Quote B", links to Quote A/B, Draft message). Below: stat cards (price gap if like for like, vanished, moved, new, changed when non-zero), "In short" card, then a day grid with columns `Day | Quote A | Quote B` and a column-header row. Under 720px each day stacks and each column shows its own heading. The drawer (`aside.drawer`) holds the message box and opens from "Ask about this" or "Draft message". Escape closes it and returns focus to the opener.

## Landing
Same tokens and Satoshi. The old `.atmos` fog, grain and vignette block is removed from `index.html`. The hero keeps the particle canvas and its own fog gradient. Stamps in the "how it works" previews become pills. The `.btn.pill` keeps 999px radius on the landing only.

## Tests
`css.test.ts`: drop removed layers (`.fog`, `.grain`, `.vignette`, `.atmos`, `.candles`, `.crop::after`); keep `.hero-canvas`, `.hero-fog`, `.crop img`; add `.ov`, `.ov-legend`, `.alerts`, `.rp-resize` is interactive so is excluded. New assertions: no parchment, stamp, candle or torn-edge selectors in `styles.css`; Satoshi `@font-face` present and its file exists in `public/fonts`; licence file present; no `.page`/`.card` shadow; reduced-motion block; 360px rule sets `min-width: 0` and no fixed width above 360px on the main containers.

## Risks
- `scrollIntoView` now runs in the stage scroller, not the window. `block: 'center'` is used so the marker clears the overlays.
- Fit-width needs the stage width, so it runs after layout and on resize.
