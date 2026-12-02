# Spooky touches: requirements

Context: the full haunting pass (branch `haunting-experiments`) was reviewed and the owner kept the calm design. Two small pieces come back because they carry information without darkening or restyling anything. Everything else on main stays exactly as it is.

## R1. Ghost icon on queue cards
1.1 The small status dot on each ghost queue card is replaced by a small SVG ghost (rounded head, wavy hem, two eyes) in `currentColor`, coloured by its group exactly as the dot was (amber costs not priced, teal conditions, red claims vs fine print).
1.2 Open ghosts show the icon filled; answered (banished) ghosts show it hollow (outline only).
1.3 The icon is clearly a ghost, not a dot: about 16px of ghost height (SVG size 19), vertically centred with the card title, with a soft glow in its group colour (`filter: drop-shadow`). Open and hollow icons have the same size. The title column moves right to make room, and the card height does not change. The existing `.dot` element and all text stay in the DOM (a demo recorder relies on the text).

## R2. Banished ghosts dissolve into wisps
2.1 When an answer banishes a ghost, its glyph on the quote page dissolves: the glyph floats up about 28 px and fades over about 1.1 s while 5 or 6 green puffs (10 to 14 px) drift up 40 to 60 px and fade, all within 1.3 s, then the existing answered state shows.
2.2 Wisps animate only transform and opacity, are `pointer-events: none` and `aria-hidden`, and are removed from the DOM after the animation.
2.3 Under `prefers-reduced-motion` no wisps are created; the answered state shows at once.

## R3. Constraints and tests
3.1 No new fonts, no backdrop, no dimming, no sound, no change to layout, copy, colours or routes.
3.2 Unit tests: the icon renders filled vs hollow by status; wisp count is 5 or 6; no wisps under reduced motion. All existing tests pass and golden coverage stays 31 of 31.
