# Haunting pass: requirements

Goal: make the workspace feel haunted in the places where the haunting explains something, without losing the clear SHERPA-style layout. Every effect must tell the user something true about the quote: a cost is hidden, a cost is now answered, a line vanished, the total is not real yet. No decoration for its own sake.

Constraints for every requirement:
- Layout, copy, data, routes and element selectors stay as they are (the demo video recorder relies on them). Effects are added on top.
- Animate only `transform`, `opacity` and `filter`. No layout shift.
- Under `prefers-reduced-motion: reduce`, every effect shows its final state at once (use `reducedMotion()` from `lib/motion.ts`).
- No effect delays information by more than 1.5 s, and text contrast stays at WCAG AA.
- All existing tests stay green; golden coverage stays 31 of 31.

## R1. One ghost glyph
1.1 A single small SVG ghost (rounded head, wavy hem, two eyes) is the app's ghost symbol, drawn in `currentColor`.
1.2 It replaces the status dot on ghost queue cards and appears on each marker on the quote page, coloured by category (costs not priced, conditions, claims vs fine print).
1.3 Banished ghosts show the glyph outlined (hollow), open ghosts filled.

## R2. Ghosts rise off the words
2.1 When a quote's ghosts first appear (scan finished or sample opened), each marker's ghost rises from its word: starts at the word, translucent and slightly blurred, floats up about 24 px and settles as the marker.
2.2 Rises are staggered in reading order, 60 ms apart, and the whole sequence is capped at 1.5 s however many ghosts there are.
2.3 It plays once per quote load, not on every re-render or filter change.

## R3. Haunted wording
3.1 While a ghost is open, the wording it sits on has a soft spectral glow (ectoplasm green-cyan, low opacity) that breathes slowly (about 4 s per cycle).
3.2 Selecting a ghost in the queue brightens its wording's glow and gives it one short shiver (about 300 ms).
3.3 When the ghost is banished the glow fades out over 600 ms and the wording returns to normal.

## R4. Banishing
4.1 When an answer banishes a ghost, its marker dissolves: 4 to 6 small wisps drift up and fade (about 900 ms) and the glyph becomes hollow (R1.3).
4.2 The queue card dims and gets a small "Banished" stamp that fades in.
4.3 The true-total row that changed "materialises": it goes from blurred and translucent to sharp over about 500 ms, then the existing count-up runs.

## R5. The pending total is a ghost
5.1 While the true total is pending, the total figure is shown translucent with a faint, slow flicker and the existing "Pending, N unknown" label. It must still be readable.
5.2 When the last unknown is answered, the figure solidifies (opacity and blur settle over about 700 ms) with one soft glow.

## R6. Séance
6.1 Vanished lines in the day-by-day table fade like spirits: text at reduced opacity with a slight blur and the ghost glyph before the line. Hovering or focusing a vanished line restores full clarity so it can be read.
6.2 Moved lines show a small dotted drift arrow pointing to the day they moved to.
6.3 On opening the séance, the headline ("Quote B is ₹X per person cheaper. Here is what vanished.") fades in through a brief candle-like flicker (under 1 s).

## R7. Atmosphere
7.1 A very faint fog drifts along the outer edges of the quote viewer (radial gradients, opacity at most 0.12, `pointer-events: none`), never over the centre of the page where text is read.
7.2 Empty states (no ghosts left, no quote loaded) show the ghost glyph floating gently with the existing message.

## R8. Tests and evidence
8.1 Pure helpers for timing (stagger delays with the 1.5 s cap, once-per-load guard, reduced-motion final states) live in `lib/` with unit tests, and a property test that the stagger never exceeds the cap for any ghost count.
8.2 A web test checks that under reduced motion every haunting class resolves to its final state.
8.3 Update the README design section in two or three sentences.

# Round 2

## R9. Lantern reveal
9.1 A "Lantern" toggle in the quote viewer dims the page to near-dark; a soft circular lantern follows the pointer (or keyboard focus) and lights the page under it. Ghost wording glows through the dark everywhere, so the hidden costs stand out at a glance.
9.2 On first opening a quote, a one-time lantern sweep (about 1.2 s, top to bottom) reveals the page and the ghosts rise as it passes them (ties into R2), then the lantern turns off. Skippable by any key or click.
9.3 Lantern mode never hides text from screen readers, never blocks clicks, and is off under reduced motion.

## R10. Sound (off by default)
10.1 Tiny sounds synthesised with the Web Audio API (no audio files): a soft breath when ghosts rise, a low hum while the total is pending, a light chime when a ghost is banished, and a warm chord when the true total is complete.
10.2 A speaker toggle in the top bar, off by default, remembered in localStorage. Each sound has a visible caption toast ("A ghost was banished") so nothing depends on hearing it.

## R11. Gentle mode
11.1 A "Gentle mode" switch (in the Your trip card or top bar) that turns off fog, flicker, wisps, lantern and sound for anyone who wants a calm view, regardless of the OS reduced-motion setting. Remembered in localStorage.
11.2 Under Gentle mode the app looks and works exactly like the current calm design.

## R12. Haunted copy touches (no change to meaning)
12.1 Empty and loading states use short in-world lines: scanning "Listening for ghosts in the fine print...", all banished "The quote is at peace. Every cost is known.", séance with no changes "Nothing vanished between these two quotes."
12.2 Plain-language labels in the queue, total and buttons stay exactly as they are.

## R13. Haunted atmosphere and type (inspired by other entries; original implementation, no copied code or images)
13.1 Backdrop: behind the workspace panels, a dark candlelit scene made only in CSS/canvas (no image files): deep violet-black base, two or three warm candle glows near the lower corners that flicker very slightly, a faint moon-like glow at the top, and slow drifting dust motes. Panels become slightly glassy (translucent dark with backdrop blur) so the scene shows at the edges. The quote page itself stays fully opaque and readable.
13.2 Display font Creepster (SIL OFL, via @fontsource/creepster, bundled) used ONLY for: the GHOST FARE wordmark, the séance headline's first words, and the "Banished" stamp. Typewriter font Special Elite (SIL OFL, via @fontsource/special-elite) used for in-world lines (R12), the ghost labels on the quote page, and the drafted agency message preview. Satoshi stays for every functional label, number and table.
13.3 Section headers in the rails get numbered mono labels in the style "01 / COSTS NOT PRICED", "02 / CONDITIONS THAT CAN COST YOU", "03 / CLAIMS VS FINE PRINT", and the true-total panel "04 / TRUE TOTAL". Status chips use bracket style: [PENDING], [6 UNKNOWN], [AT PEACE].
13.4 A spectral violet accent (used for halos, mist and backdrop only) joins the existing mint and amber; text colours and contrast are unchanged.
13.5 Gentle mode (R11) also turns the backdrop into a plain dark background and the display fonts back to Satoshi.
