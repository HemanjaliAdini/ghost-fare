# Spooky touches: design

Only R1 and R2 come back from `haunting-experiments`: the ghost glyph SVG and the wisp idea. Nothing else is ported.

## R1. Queue card icon
- `ghostIcon(size, hollow)` in `apps/web/src/lib/dom.ts` gets an optional `hollow` flag that adds the class `is-hollow`. Existing calls are unchanged.
- The queue card keeps its `.dot` span (and all text). The icon (`ghostIcon(19, hollow)`, about 16px of visible ghost) sits inside it, absolutely centred. The `.dot` box is 16px wide and 17px tall (the title's line height), the grid column is 16px, so the icon centres on the first title line and the title text shifts right with no overlap. The first row is already taller than 17px because of the status pill, so card height does not change. `.ix .dot .gicon` has `filter: drop-shadow(0 0 4px currentColor)` for a glow in the group colour; filled and hollow icons are the same size.
- `.ix .dot` loses its filled background and takes `color: var(--c)`, so the group colours (amber, teal, red) apply as before. Answered cards keep the inline green `--c`.
- `.gicon.is-hollow path` draws an outline (fill none, stroke currentColor).
- `iconStyle(status)` in `lib/spooky.ts` maps `open` to `filled` and every other status to `hollow`.

## R2. Banish wisps
- `lib/spooky.ts` (pure): `wispSpecs(seed, reduced)` returns 5 or 6 specs (drift -18 to +18 px, rise 40 to 60 px, size 10 to 14 px, delay 0 to 150 ms), none when reduced. Each rise lasts 1.1 s, so the last wisp ends by 1.3 s.
- `banishWisps(id)` in `main.ts` runs in the answer handler when a ghost goes from open to not open. It appends an `aria-hidden`, fixed-position `.wisps` layer (z-index 60) to the body at each of that ghost's glyphs, so the page container cannot clip it, and removes it after `WISP_MS + 100` ms.
- CSS `wisp-rise` animates only transform and opacity; `.wisps` is `pointer-events: none`. The existing reduced-motion rule disables animation, and no wisps are created at all in that case.

## Tests
`apps/web/test/spooky.test.ts`: filled vs hollow by status, wisp count 5 or 6, value ranges, none under reduced motion, timing within 1.3 s.
