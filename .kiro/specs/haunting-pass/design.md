# Haunting pass: design

Presentation only. No change to `packages/engine`, fixtures, routes, copy, or any existing element id or class. Effects are added classes, added child elements and new CSS. All money and ghost logic still flows through the engine.

## Principles
- **The base style is the final state.** Every animation is a `from` state that eases into the normal style (or, for loops, oscillates around it). `@media (prefers-reduced-motion: reduce)` already sets `animation: none` and `transition: none` on `*, *::before, *::after`, so removing the animation leaves the final state. JS never has to undo anything.
- **Only `transform`, `opacity` and `filter` are animated.** The existing `bloom` (box-shadow) and `ping` (outline) animations are replaced by opacity animations on a halo pseudo-element, so the rule holds for the whole app. A static `box-shadow` on a pseudo-element is allowed, because only its opacity changes.
- **JS skips the effect under reduced motion.** `pulse()` already does. New code asks `effectMs(effect, reduced)` and gets 0.
- **No delay over 1.5 s.** `EFFECT_MS` holds each duration. `riseSchedule` keeps the last rise's delay plus its duration within 1500 ms.
- **Contrast.** Text is never faded below the level that keeps 4.5:1. Vanished lines use `--text-0` at 0.8 opacity (about 9:1 on the day card). The pending total uses opacity 0.78 to 0.92 on amber (at least 5.4:1 on the card). Dimmed queue cards change colour and border, not opacity.
- **Names.** `styles.css` may not contain the strings checked by `css.test.ts` (old decoration words and the old atmosphere class). The fog is therefore called `mist` in code and in the CSS.

## Pure helpers: `apps/web/src/lib/haunting.ts`
No DOM, no timers. Each takes `reduced` as a parameter so tests need no `matchMedia`.

| Export | Purpose |
|---|---|
| `EFFECT_MS` | Duration table: `rise` 600, `shiver` 300, `haloOut` 600, `wisps` 900, `materialise` 500, `solidify` 700, `flicker` 900, `ping` 1400 |
| `effectMs(effect, reduced)` | 0 when reduced, else the table value |
| `riseSchedule(count, reduced)` | `{ delays, totalMs }`. Delays are `i * min(60, (1500 - rise) / (count - 1))`. Under reduced motion all delays are 0 and `totalMs` is 0 |
| `OnceGuard` | `claim(key)` is true the first time per key, then false. `has(key)`. One guard per quote load, so a re-render or filter change never replays a rise |
| `wispCount(seed)` | 4, 5 or 6 |
| `wispSpecs(seed, reduced)` | `[]` when reduced, else `wispCount(seed)` entries `{ dx, delay, size }`, deterministic in the seed |
| `materialiseTiming(reduced)` | `{ fadeMs, countDelayMs }`; the count-up starts after the fade. Both 0 when reduced |
| `totalPhase(wasPending, isPending)` | `'solidify'` only when the total goes from pending to complete, else `'none'` |
| `driftDirection(from, to)` | `'down'`, `'up'` or `'none'` for a moved séance line |

## Ghost glyph (R1)
`ghostIcon` in `dom.ts` stays the single glyph. Hollow is a CSS state: `.is-answered .gicon path` sets `fill: none` and a 1.7 px `currentColor` stroke. It applies to `.mark.is-answered`, `.ix.is-answered` and `.pin.is-answered`.
- Queue cards: the `<span class="dot">` stays (selector kept) and now holds the glyph. `.ix .dot` loses its circle background, so the glyph takes the place of the status dot. The grid column grows from 8 px to 14 px.
- Markers: the glyph on each first marker is already category-coloured through `--glow-c`. A banished marker keeps its glyph (hollow, opacity 0.8) instead of hiding it.

## Rise (R2)
`reveal(id)` in `summon()` now uses `riseSchedule` (60 ms steps, capped) instead of 120 ms steps. Reading order is unchanged (claim first, then top to bottom).
- `Scan.risen: OnceGuard` is created in `startScan`. `riseMarkers(id)` claims the id, then adds `rising` for 700 ms to the ghost's markers.
- Uploads: OCR finishes after the summon, so markers do not exist yet. `renderPages` finds ghosts that are summoned, have markers and have not risen. Their markers are created hidden (`pre`) and risen on the same stagger. Re-renders and filter changes find the guard claimed and do nothing.
- CSS: `.mark.rising .glyph` runs `float-up` (from: translateY 24 px, opacity 0, blur 3 px, to: rest). `.mark.rising::after` lights the halo in.

## Haunted wording (R3)
`.mark::after` is a halo: inset -3 px, ectoplasm background at low alpha, static box-shadow, `pointer-events: none`. Opacity breathes 0.35 to 0.7 over 4 s (`halo-breathe`). Base opacity (no animation) is 0.5.
- Selected: `.mark.is-selected::after` uses `halo-breathe-hi` (0.7 to 1). Base opacity 0.9.
- Shiver: `select()` adds `shiver` for 300 ms to every marker of the ghost. Keyframes are `transform: translateX`.
- Banished: `.mark.is-answered::after { opacity: 0 }`. `refreshGhostStates` adds `banishing` for 900 ms to the markers of a ghost that just changed from open to answered. `.mark.banishing::after` runs `halo-out`, a 600 ms fade from 0.5 to 0.

## Banishing (R4)
`refreshGhostStates` is the one place that sees every status change (ghost answers, manual component answers, resets). `Scan.statusSeen` records the last status per ghost. An open to non-open change calls `banishFx(id)`:
- Wisps: 4 to 6 `<span class="wisp">` inside a `<span class="wisps">` appended to the marker's `.glyph`. Each runs `wisp-rise` (transform and opacity, 900 ms) with its own `--dx`, `--delay` and `--size`. The container is removed after 1000 ms. Not created under reduced motion.
- Queue card: `renderIndex` adds `<span class="ix-banished">Banished</span>` to answered cards. `.ix.just-banished .ix-banished` fades in over 500 ms. Dimming is colour and border (see Principles).
- True-total row: `renderTotal` keeps `Scan.rowKinds`. A row whose state kind changed gets `materialise` on its cells (opacity and blur to sharp, 500 ms). Its count-up starts after `countDelayMs` (the amount shows `₹0` until then). First render and rows that did not change are untouched.

## Pending total (R5)
The foot cell gets `ghostly` while pending: opacity 0.85 at rest, `pend-flicker` between 0.78 and 0.92 over 5 s. It is a `td`, so the label text and the "Pending · N unknown" copy are unchanged. When `totalPhase(Scan.wasPending, pending)` is `'solidify'` the ready cell gets `solidify`: from opacity 0.35 and blur 6 px to sharp over 700 ms, with one soft drop-shadow glow in the filter keyframes.

## Séance (R6)
- Vanished lines: `.m-vanished .txt` gets `--text-0`, opacity 0.8 and `blur(0.5px)`. The item has `tabindex="0"` and a `<span class="spirit">` holding `ghostIcon(14)` before the text. `:hover` and `:focus-within` set opacity 1 and no filter (150 ms transition).
- Moved lines: a `<span class="drift down|up">` sits before the existing route text (a dotted line with a head). It drifts 3 px along its axis in a loop. Direction comes from `driftDirection(fromDay, toDay)`. It is `aria-hidden`; the route text carries the meaning.
- Headline: `h1#seance-h` gets `flicker-in` (opacity keyframes, 900 ms, ends at 1).

## Atmosphere (R7)
- Mist: `.stage-wrap::before`, absolute, `inset: 0`, `pointer-events: none`, `z-index: 1`, `opacity: 0.1`. Two radial gradients, one at the left edge and one at the right, each 8% wide, so the centre is empty. It drifts with `transform` over 18 s. It only exists in the workspace (`.stage-wrap`); the landing page keeps its own atmosphere.
- Empty states: `emptyGhost()` in `dom.ts` returns `<span class="float-ghost" aria-hidden="true">` holding a 28 px glyph. It is added before the existing message in the rail (`.no-ghosts`), the ghost panel (`.empty-state`) and the Message tab ("Nothing left to ask"). `float-idle` is a 3.6 s transform loop. "No quote loaded" has no screen in this app (the landing page is the empty state), so nothing is added there.

## Tests
- `haunting.test.ts`: schedule examples, the property test (for any count 0 to 5000, every delay plus the rise duration is at most 1500 ms, delays do not decrease), the once-guard, wisp counts, timings, phases, drift directions, and that `effectMs` is 0 for every effect when reduced and at most 1500 otherwise.
- `haunting-css.test.ts` (R8.2):
  - every keyframes block in `styles.css` uses only `transform`, `opacity` and `filter`, and no transition touches a layout property or a shadow;
  - the reduced-motion block removes animation and transition on `*`, `::before` and `::after`;
  - the base rule of every haunting class is its final state (no `opacity: 0` or `visibility: hidden` except the halo of a banished marker, and opacity of vanished text, pending total and mist within their limits);
  - fog opacity is at most 0.12 and ignores the pointer;
  - the old element classes still exist in `main.ts` (`ix`, `mark`, `glyph`, `chip`, `ledger-table`, `seance`, `item`).
- Existing tests, including golden coverage (31 of 31), are not touched.

## Risks
- `filter` on a `td` is supported in current Chrome, Firefox and Safari, but the cells are animated directly (not the `tr`) to stay safe.
- Hollow glyph on a white quote page is a thin coloured stroke. The category colour and the text chip carry the meaning too.
- The mist overlays the stage bar and dock at the extreme edges. At 0.1 opacity and 8% width it does not change their text contrast measurably.
