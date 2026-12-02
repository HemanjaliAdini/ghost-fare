# Backdrop and labels: design

Presentation only. No change to `packages/engine`, fixtures, routing or any function in `apps/web/src/lib`. Everything from the `haunting-experiments` branch that is not in `requirements.md` stays on that branch: no motion, no new fonts, no lantern, no sound, no gentle mode, no drifting dust or flickering glows.

## Backdrop (R1)
- `index.html` gets one element after the skip link: `<div class="backdrop" aria-hidden="true"></div>`. It is empty; the scene is a stack of CSS gradients on that element, so there are no image files and no extra spans.
- `.backdrop`: `position: fixed; inset: 0; z-index: -1; pointer-events: none`. A negative z-index puts it above the canvas background (the `body` colour) and below all content, so no stacking context is added to `#app`, the drawer or the mobile sheets.
- Layers, top to bottom: a faint cool glow at the top centre, three warm glows (lower left, lower right, lower middle, all partly off screen), and a vertical violet-black base (`#140e24` to `#09070f`). Colours are literal values; no new custom properties.
- `body.is-landing .backdrop { display: none }`. The landing page keeps its own look. `main.ts` already toggles `is-landing`.
- The scene shows on the scan workspace and the séance page. Both live under `#app`, and neither sets an opaque background on its outer container (`.ws`, `.seance-page`).

## Glass (R1.2, R1.3)
All inside `@media (min-width: 1100px)`, so below 1100px every panel keeps its opaque `--panel` colour.
- `.topbar, .stage-top, .stage-dock, .alerts, .rail, .rpanel` get `background: rgba(21, 24, 31, .8)` and `backdrop-filter: blur(10px)` (with the `-webkit-` prefix).
- `.stage-wrap` becomes transparent so the scene shows beside the quote page. `.page` stays `#fff`, so the quote page is fully opaque.
- Text colours are not touched. The panel colour at 80% over a near-black scene stays within a few percent of `#15181F`, so the existing contrast ratios hold. The brightest glow is capped at 34% alpha, under an 80% panel.
- The message drawer and the mobile sheets stay opaque.

## Numbered labels (R2)
- New class `.sec-no`: `var(--mono)` (IBM Plex Mono is already loaded for panel labels), `letter-spacing: .08em`, `color: var(--text-2)`, `white-space: pre`.
- Each header keeps its original text node. The number is a sibling `<span class="sec-no" aria-hidden="true">01 / </span>` placed before it, so screen readers and the demo recorder see the original text.
  - Queue group headings in `renderIndex`: number is the group's position in `GROUPS` (01 costs, 02 conditions, 03 claims). A group with no ghosts is not drawn, and the others keep their numbers.
  - Right panel label `#rp-label`: `<span class="sec-no" id="rp-no">04 / </span>` then the text node. `setTab` currently sets `label.textContent`, which would delete the span. It now updates only the text node and hides `#rp-no` unless the True total tab is open, because "04 / Ghost" would be wrong.

## Bracket chips (R3)
CSS only, on `.st` (Open, Answered, Unknown, Pending, ghost counts, Confirmed and similar):
```
.st { gap: 0; text-transform: uppercase; letter-spacing: .04em; }
.st::before { content: '['; content: '[' / ''; }
.st::after  { content: ']'; content: ']' / ''; }
```
The second `content` declaration (alt text after the slash) makes screen readers skip the generated brackets; browsers that do not support it use the first. `text-transform` changes how text is drawn, not the DOM text.

## Tests (R4)
New `apps/web/test/backdrop.test.ts`, reading `styles.css` and `index.html` as `css.test.ts` does:
1. `.backdrop` rule has no `animation`, no `transition`, and no `url(`; no `@keyframes` is used by it; `index.html` has the element.
2. `.page` still has an opaque `background: #fff`, and no glass rule (`backdrop-filter`, `rgba`) targets `.page`, `.stage` or `.crop`.
3. Glass rules are inside the `min-width: 1100px` media query; no glass selector appears outside it.
4. Source of `main.ts` builds `sec-no` spans for the three group headings and `#rp-no`, and `GROUPS` titles are unchanged (imported and checked), so the original header texts remain.
5. `.st::before` and `.st::after` produce brackets; no brackets are added in `main.ts` text.
6. No new font files or `@font-face` beyond the existing set.

Existing tests and the golden report (31 of 31) run unchanged.
