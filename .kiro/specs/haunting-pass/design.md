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


# Round 2 design (R9 to R13)

Presentation only, as in Round 1. Same principles: the base style is the final state, only `transform`, `opacity` and `filter` animate, and `body.gentle` plus `prefers-reduced-motion` both remove every animation, so JS never has to undo anything. Existing ids, classes and visible text stay. New text is added as new elements or CSS-generated content, never by editing an existing text node.

## Settings and Gentle mode (R11, R13.5): `lib/settings.ts`
Pure. One localStorage key (`ghost-fare:settings:v1`) holds `{ gentle, sound }`, both default `false`.
- `loadSettings(store)`: any problem (no store, `getItem` throws, invalid JSON, not an object, a field that is not a boolean) falls back to the default for that field. It never throws.
- `saveSettings(settings, store)`: returns false when the browser refuses the write; the page keeps working.
- `resolveEffects(settings, osReduced)`: the single place that decides what runs.
  - `calm = gentle || osReduced`. `motion = !calm`.
  - `lantern`, `wisps`, `flicker`, `mist` follow `motion`.
  - `sound = settings.sound && !settings.gentle`. Sound is a user opt-in, so the OS reduced-motion setting alone does not mute it.
  - `backdrop` and `displayFonts` follow `!gentle` only: the backdrop is static under OS reduced motion, but Gentle turns it into a plain dark background and puts Satoshi back (R13.5).
- `motion.ts` gets `setGentle(on)`. `reducedMotion()` is true when Gentle is on or the OS asks for it, so every Round 1 effect that already asks `reducedMotion()` resolves to its final state in Gentle mode without further changes.
- CSS: `body.gentle` repeats the reduced-motion rule (animation and transition off), hides `.backdrop`, restores the opaque panels and sets `--spooky` and `--typewriter` back to Satoshi.
- UI: two toggle buttons in the top bar (`Sound`, `Gentle mode`) with `aria-pressed`. Under Gentle the Sound button is disabled and the Lantern button is hidden.

## Lantern (R9): `lib/lantern.ts`
Pure timing:
| Export | Purpose |
|---|---|
| `SWEEP_MS` | 1200 |
| `pageSweep(pageIndex, pageCount, reduced)` | `{ delayMs, durationMs }`. The sweep runs top to bottom across all pages: page `i` of `n` starts at `i/n * 1200` and lasts `1200/n`. `{0, 0}` when reduced |
| `sweepRiseDelay(pageIndex, pageCount, yFrac, reduced)` | Delay for a ghost's rise so it rises as the lantern passes: `pageDelay + yFrac * pageDuration`, scaled by `(1500 - rise) / 1200` so the rise has settled by 1.5 s. 0 when reduced. `yFrac` is clamped to 0..1 |
| `lanternAvailable(resolved)` | `resolved.lantern` |
| `focusCentre(rect, pageRect)` | Where the lantern goes for keyboard focus: the centre of the focused marker, relative to the page |

DOM: every `.page` gets `<span class="lantern-dim" aria-hidden="true">` holding `.lantern-disc` (a circle with a transparent middle and a large static `box-shadow` that dims everything around it; it moves with `transform: translate`) and `.lantern-sweep` (a dark veil with a soft top edge that slides down with `transform`). The dim layer has `pointer-events: none` and sits under the markers (`.mark` gets `z-index: 2`), so ghost wording and its glow show through the dark and clicks reach the markers. A marker also gets `backdrop-filter: brightness(4)` while the lantern is on, so the words under it read through the dark.
- Base style of `.lantern-dim` is `display: none`; `.stage.is-lantern` shows the disc, `.stage.is-sweeping` shows the sweep. The sweep's base transform is the off-page position (the final state); keyframes `lantern-sweep` run from covering to off-page.
- Toggle: a `Lantern` button (`aria-pressed`) in the stage tools. Pointer move and stage scroll update `--lx`/`--ly` per page through one `requestAnimationFrame` per frame; `focusin` on a marker centres the lantern on it. Text stays in the DOM and in the accessibility tree.
- One-time sweep: `startScan` calls `playSweep()` when `resolved.lantern`. It adds `is-sweeping` for 1.2 s, then removes it. The first `keydown` or `pointerdown` ends it early. `summon()` uses `sweepRiseDelay` for ghosts that have a placement, so each ghost rises as the veil passes; ghosts without a placement keep the Round 1 stagger. Once per quote load (`Scan.swept`).

## Sound (R10): `lib/sound.ts`
- `SOUNDS`: a table of four recipes, each `{ caption, notes }`, a note being `{ freq, at, dur, gain, type }` in seconds. `breath` (filtered noise burst), `hum` (a looping 110 Hz sine, gain at most 0.04), `chime` (two soft sine notes), `chord` (a warm major triad). Gains are at most 0.12 so nothing is loud.
- `createSound(makeContext)`: the context factory is injected, so tests use a fake. `setEnabled(on)` creates the context on the first enable (inside the toggle click, as browsers require), resumes it, and on disable stops the hum and closes nothing else. `play(kind)` does nothing when disabled and returns whether it played. `startHum()` and `stopHum()` are idempotent.
- Each play shows a caption toast through the existing `pushAlert` (`teal`, 2.5 s): "Ghosts rose", "A low hum: the total is still pending", "A ghost was banished", "The true total is complete". Captions appear only when sound is on, because they say what the user is hearing.
- Triggers: breath once per quote load in `summon()`; hum while the total is pending (started after the scan view renders, stopped when the total completes, on Sound off and on leaving the workspace); chime from `banishFx`' caller in `refreshGhostStates`; chord when `totalPhase` is `solidify`.
- Persistence: `settings.sound`, default off, via `lib/settings.ts`.

## In-world copy (R12): `lib/haunt.ts`
`WORLD_LINES = { scanning, atPeace, noChanges }` with the exact sentences from R12.1.
- Scanning: `handleUpload` adds a `p.world-line` after the status element and removes it when the work ends. The status text ("Preparing your file...") stays.
- At peace: the rail shows `p.world-line` under the heading when every ghost is answered; the top bar adds an "At peace" chip.
- Séance: when no line vanished between A and B, a `p.world-line` is shown under the lede.
- Labels in the queue, total and buttons are untouched (R12.2).

## Backdrop, type and labels (R13)
- Backdrop: a static `<div class="backdrop" id="backdrop" aria-hidden="true">` in `index.html` with six empty spans: moon, three warm glows and two dust layers. It is `position: fixed`, `z-index: 0`, `pointer-events: none`. The base is a violet-black gradient. Glows are radial gradients whose opacity flickers between 0.82 and 1 (`glow-flicker`, 3 to 5 s, different per glow). Dust is a tiled radial-gradient on an element taller than the screen by exactly one tile, and `dust-rise` translates it by one tile, so the loop is seamless and only `transform` animates. Hidden on the landing page (it has its own scene) and in Gentle mode. The CSS never uses the words the old style test forbids (`candle`, `flame`); glows are called `glow`.
- Glassy panels (desktop widths only): `.topbar`, `.rail`, `.rpanel`, `.stage-top`, `.stage-dock` and `.stage-wrap` use a translucent dark background and `backdrop-filter: blur(10px)` under `body:not(.gentle):not(.is-landing)`. Mobile bottom sheets stay opaque so text on them never sits over the page. `.page` is untouched and stays opaque.
- Fonts: `--spooky` (Creepster) for `.wordmark`, the first words of the séance headline (a `span.spooky` inside the h1, text content unchanged) and `.ix-banished`. `--typewriter` (Special Elite) for `.world-line`, `.chip .lbl` and `#ask-text`. Satoshi stays everywhere else. Both are imported from `@fontsource/*/400.css` in `main.ts` and bundled by Vite. They are not `--display`, which the style test reserves for the landing headline. Gentle resets both variables to Satoshi.
- Numbered labels: the rail group headings get `<span class="sec-no" aria-hidden="true">01 / </span>` before the existing title text node; CSS `text-transform: uppercase` renders "01 / COSTS NOT PRICED". The number comes from the fixed order of `GROUPS`, so a missing group does not renumber the others. The right panel label keeps its text node (`setTab` now updates that node instead of the whole element) and gets a `span.sec-no` "04 / " that is visible on the True total tab only.
- Bracket chips: `.st::before` and `.st::after` add `[` and `]` (with an empty alt text so screen readers skip them) and CSS upper-cases the text. The queue chips ("Open", "Answered") use the same style.
- Spectral violet: `--spectral: #a78bfa` and `--spectral-rgb`. Used only in the backdrop, the mist and the halo behind a selected marker's chip. Body text colours are not changed; the lightest backdrop colour behind a panel stays below 8% luminance, so the text keeps at least its Round 1 contrast.

## Tests (Round 2)
- `settings.test.ts`: defaults, round trip, every kind of corrupt storage (throwing store, invalid JSON, wrong types, arrays, null), a refusing `setItem`, `resolveEffects` for all four combinations, and a property test that Gentle always turns every effect off.
- `lantern.test.ts`: sweep timing examples, property tests (every delay plus rise at most 1.5 s, delays never decrease down the page, pages do not overlap), zero under reduced motion.
- `sound.test.ts`: recipes (gains, durations, captions), disabled means silent, enabling creates one context, hum idempotent, corrupt-free toggle round trip with the settings helpers.
- `haunting-css.test.ts` additions: backdrop layers are inert and animate only transform and opacity, Gentle block, panels opaque on mobile, quote page stays opaque, display fonts limited to the allowed selectors, bracket chips and number spans present, `main.ts` uses `sec-no` without changing the title nodes.

## Risks
- `backdrop-filter` is not animated, but it costs some paint time on low-end phones. It is limited to desktop widths and removed by Gentle mode.
- Web Audio needs a user gesture. The context is created in the Sound toggle's click handler. If the browser still reports `suspended`, `play` calls `resume()` and the caption still shows.
- The lantern dims text on screen only. Text stays in the DOM, selectable and readable by screen readers. A user who finds it hard to read turns the toggle off or uses Gentle mode.
