# Landing redesign: design

Presentation only. Routes, fixtures, the upload flow, the séance diff, the pricing engine and the WhatsApp links are reused unchanged. No data or logic changes.

## Files

| File | Role |
|---|---|
| `apps/web/src/lib/particles.ts` | Pure: ghost silhouette test, silhouette sampling, device cap, one physics step. Unit tested. |
| `apps/web/src/lib/story.ts` | Pure: story-line opacity and blur from line position, how-it-works step from scroll progress. Unit tested. |
| `apps/web/src/lib/hero.ts` | Canvas controller: sizing, draw loop, cursor scatter, pause rules, cleanup. Browser only. |
| `apps/web/src/lib/landing.ts` | Builds the landing sections from a small `LandingDeps` object (upload handler, strip painter). |
| `apps/web/src/lib/dom.ts` | Adds `wordmark()` shared by the landing nav and the app bar. |
| `apps/web/src/landing.css` | All landing styles, imported after `styles.css`. |
| `apps/web/src/styles.css` | Old landing block and lantern removed. Tokens, buttons, type and parchment adjusted for R3. |
| `apps/web/src/main.ts` | `renderLanding` delegates to `landing.ts`. Calls a cleanup before any other view renders. Lantern removed. |

## Tokens (R1)

- Canvas `--ink: #0a0a0b`, `--midnight: #101114`. Text `--bone: #ece8df`, secondary `--grey: #8a8d93` (5.3:1 on #0a0a0b). Teal `--ecto: #5ef0d6` for ghost accents only. Amber only on money.
- Fonts: `--display` Fraunces (weight 300 to 400), `--sans` Inter Variable, `--mono` IBM Plex Mono. Newsreader stays for body text inside parchment cards.
- Labels: Inter 11 to 12px, uppercase, `letter-spacing: .18em` to `.3em`.
- Pills: `.btn` is a slim pill. `.btn.primary` is bone fill with dark text. Default is dark glass with a 1px `rgba(255,255,255,.18)` border. Primary actions end with `→`.
- Dividers: `1px solid rgba(255,255,255,.08)`. No cards on the landing page.
- Parchment (`.card`, `.day`, `.page`, ledger) is desaturated: `--parchment: #ebe3d0`, `--parchment-edge: #cfc3a6`.

## Landing structure

```
<header class="site-nav">   fixed, glass, wordmark | links | pill
<main>
  section.hero              100svh, canvas.hero-canvas (aria-hidden) + .hero-copy
  section.story             5 <p class="story-line"> in a tall block
  section#how               sticky two-column block, list + preview frame
  section.samples           three tiles + séance tile
  section#upload            two columns: copy | drop card
  section#kiro              4 facts
<footer>                    4 columns + bottom line
```

Nav and section anchors scroll with `scrollIntoView` and call `preventDefault`, because the URL hash is the router (`#scan=a`, `#seance`). Séance and sample links are real `<a href="#...">` routes.

### Hero and particles (R2.2, R4.1)

- `insideGhost(u, v)`: unit-box test of the same silhouette as the existing `ghostArt` (dome, straight sides, zig-zag hem), with two eye holes and a mouth hole. Pure, so it is testable without a canvas.
- `sampleMask(inside, count, seed)`: rejection sampling with a seeded PRNG (mulberry32). Bounded attempts (`count * 40`), so an empty mask returns `[]` instead of looping.
- `particleCap(viewportWidth)`: 900 under 768px, else 2500.
- `stepParticle(p, pointer, dt)`: spring toward home plus a slow sine drift. Inside the pointer radius it adds an outward push. Velocity is damped. No allocation.
- `hero.ts` draws with `fillRect` in three alpha buckets (fewer `fillStyle` changes), a few dozen static stars, and nothing else. Fog is CSS gradients on a decorative element, not canvas.
- Canvas size = CSS size x `min(devicePixelRatio, 2)`. A `ResizeObserver` rebuilds the particles.
- The loop runs only while the hero is intersecting and `document.visibilityState === 'visible'`. `IntersectionObserver` and `visibilitychange` start and stop it.
- The pointer is read from `window` `pointermove` for `pointerType === 'mouse'` only. The canvas itself has `pointer-events: none`.
- Reduced motion: build once, draw one frame, no loop, no pointer listener. Resize redraws one frame.

### Story (R2.3, R4.2)

`storyLineState(centerY, viewportH)` returns `{ opacity, blur }`. Let `d = min(1, |centerY - viewportH/2| / (viewportH/2))`. Below `d = 0.12` the line is fully sharp. From there a smoothstep takes opacity from 1 to 0.16 and blur from 0 to 8px at `d = 0.75`. The function is symmetric, bounded and non-increasing in `d`.

A scroll listener (passive, one `requestAnimationFrame` per frame) reads each line's `getBoundingClientRect()` and sets `opacity` and `filter`. It is attached only while the section is near the viewport. Under reduced motion no listener is attached and the CSS shows every line at full opacity.

### How it works (R2.4)

- Left: an `<ol>` of three `<button class="how-item" aria-pressed>` items with a number, title, one muted sentence and an "Open" link to the view. Active is bone white, others are dim.
- Right: `.preview-frame` with three panes, only the active one visible (`hidden` on the others).
  - 01: the existing redacted Quote A strip, painted by the existing `paintStrip`, unchanged.
  - 02: `buildSeance(A, B)` from the real fixtures. The headline is `summary.headline`. The VANISHED line is the first vanished entry of the timeline. Nothing is hardcoded.
  - 03: a mini ledger from `newSession(A).components` (first four lines, "Not priced yet") and two stamps, PENDING and TRUE TOTAL. No number is shown, so no total is invented. A CSS animation alternates which stamp is lit. Without animation both stamps are visible, joined by an arrow.
- Desktop (min-width 900px): the section is about 260vh tall with a sticky 100vh inner block. `activeStep(progress, 3)` maps scroll progress through the section to the active item. Click and keyboard still work. Mobile: no sticky block, the preview stacks under the list.

### Samples strip (R2.5)

Four links styled as understated tiles: A, B, C and the séance. Quote C is a bundled fixture, so its tile is always shown.

### Bring your own quote (R2.6)

Left column copy and privacy note. Right column a dark card. A visually hidden `<input type=file id=file>` with a `<label class="drop" for=file>` as the drop zone. `dragenter/dragover/dragleave/drop` handlers toggle `.is-over` and pass the first file to the existing `handleUpload`. `:focus-visible` on the input draws a ring on the label. The existing `role=status` element shows upload messages.

### Built with Kiro (R2.7)

Four facts. The tests-passing number comes from the build-time constant `__TESTS_PASSING__`, which `vite.config.ts` fills from `docs/test-summary.json` if that file exists. When it does not, the fact is omitted. "3 specs", "3 hooks" and "1 MCP power" are fixed text linking to repo paths.

### Footer (R2.8)

Four `<nav>`-labelled columns. External links use `rel="noopener noreferrer"`.

## App views (R3)

- The sticky `.bar` gets the shared wordmark. `.badge`, `h3`, `.eyebrow`, `.btn` use Inter. Display headings use Fraunces at light weight.
- The ambient background keeps fog and grain but loses the warm candle gradients, so it matches the near-black canvas.
- Ledger, ghost panel, day cards and quote pages stay parchment, desaturated.

## Accessibility and performance

- Landmarks: `header`, `main`, `footer`, `nav` with labels. One `h1` (hero), `h2` per section, `h3` inside.
- Story lines are real text. Contrast: bone on ink 15:1, grey on ink 5.3:1.
- Every decorative layer (`.hero-canvas`, `.hero-fog`, `.atmos`, `.grain`, `.vignette`) has `pointer-events: none` and `aria-hidden="true"`. `css.test.ts` asserts it.
- 360px: no fixed widths over 100%, `overflow-x: clip` on the landing root, nav collapses to wordmark and pill, footer columns go 2 then 1.
- All animation is wrapped by the existing `prefers-reduced-motion` block, plus the JS checks above.

## Testing

- `particles.test.ts`: silhouette holes and bounds, sampling count, determinism, in-mask property (fast-check), empty-mask termination, cap by width, `stepParticle` settles to home and is pushed by the pointer.
- `story.test.ts`: opacity bounds, symmetry, monotonic in distance, full at centre, `activeStep` clamps and covers every step.
- `css.test.ts`: decorative layers list updated.
- Existing suites stay as they are.
