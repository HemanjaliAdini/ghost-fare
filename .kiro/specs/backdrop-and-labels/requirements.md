# Backdrop and labels: requirements

Context: a fuller "haunting pass" (rising ghosts, glowing wording, wisps, lantern sweep, display fonts, sound, gentle mode) was built and reviewed on the branch `haunting-experiments` (Kiro runs 26-28). In review the owner preferred the calm workspace, so only the background and two layout touches come back to main. Everything else stays exactly as it is on main.

## R1. Lamplit backdrop
1.1 Behind the workspace panels, a dark scene made only in CSS (no image files): deep violet-black base, two or three soft warm glows near the lower corners, a faint cool glow at the top. Static: no flicker, no drifting particles, no animation.
1.2 Side panels and bars become slightly glassy (translucent dark with backdrop blur) so the scene shows at the edges, from 1100px wide up. Below that, panels stay opaque.
1.3 The quote page itself stays fully opaque. Text colours and contrast are unchanged (WCAG AA).
1.4 The same backdrop also sits behind the séance page.

## R2. Numbered section labels
2.1 Section headers get a number prefix: "01 / Costs not priced", "02 / Conditions that can cost you", "03 / Claims vs fine print", and the right panel "04 / True total". The number is a separate span; the original text node stays unchanged (a demo recorder matches on it).

## R3. Bracket chips
3.1 Status chips (Open, Answered, Unknown, Pending, ghost counts in the top bar) are shown in a bracket style, for example [OPEN], [UNKNOWN], [16 GHOSTS], using CSS only (pseudo-elements and text-transform), so the DOM text stays the same.

## R4. Tests
4.1 A test checks: the backdrop has no animation and no image URLs, the quote page background stays opaque, the number prefixes exist as separate spans, and the original header texts are still present.
4.2 All existing tests pass and golden coverage stays 31 of 31.
