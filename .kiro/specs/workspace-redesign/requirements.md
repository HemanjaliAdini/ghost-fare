# Workspace redesign: requirements

## Why
The owner's reference is her previous hackathon project, SHERPA ("The Golden Hours", EDTH London 2026): a casualty-evacuation command-and-control screen. What makes it read as good design is clarity, not decoration:
- the app itself is the hero: one full-screen, dark operational workspace with the main object (a map) in the centre and panels around it;
- a calm neutral grey scale (#0E1014, #15181F, #1F232B, #2C323E, #646A79, #A2A6AF, #C9CFDE, #EBEBF0), ONE accent colour, and semantic colours used only for meaning (danger red, warning amber, success green);
- one clean sans-serif font everywhere, small crisp labels, generous but consistent spacing;
- information as structured cards and alerts: timestamp or tag, a short bold title, one plain sentence ("05:45Z Road closed · Enemy drone watching the road: 4 routes re-planned around it");
- coloured status dots on entities and a legend;
- no paper textures, stamps, candles or fog.

Ghost Fare's app views (scan, ledger, séance) currently use parchment, wax stamps, candles and deckled edges. They should become a clean quote-audit workspace in the SHERPA style. The ghost identity stays through the glowing ghost markers on the quote and the particle-ghost landing hero.

## R1. Visual system (app views)
1.1 Grey scale above as CSS variables; background #0E1014, panels #15181F, raised cards #1F232B, borders #2C323E, secondary text #A2A6AF, primary text #EBEBF0.
1.2 One accent: ectoplasm teal #5EF0D6 (ghosts, focus, primary buttons). Semantic: amber #F5B14C for "cost not priced", red #F0605D for "claim contradicted / vanished", green #7FEEB7 for "answered / banished". Nothing else coloured.
1.3 One font: Inter (already installed) for all UI; IBM Plex Mono only for money and counts. Remove Fraunces from app views (the landing page may keep it for the hero headline only).
1.4 Remove parchment, ruled lines, wax stamps, candles, torn edges and paper textures from app views. Status is shown with small pills and dots.
1.5 Radius 8px for cards, 6px for pills; 1px borders; shadows only on floating elements (panels over the document, toasts).

## R2. Scan workspace layout (desktop ≥ 1100px)
2.1 **Top bar** (56px): wordmark · quote name ("Quote A · Japan 6N") · counters as pills ("23 ghosts", "4 banished", "6 unknown costs") · actions on the right: "Compare" (opens séance when two quotes exist), "Draft message", "Upload".
2.2 **Left rail (280px): Ghost list**, grouped under three headers with a coloured dot and count: Costs not priced (amber), Conditions that can cost you (teal), Claims vs fine print (red). Each row: status dot, short title, one-line source wording truncated, state (Open / Answered / Unclear). Click selects the ghost: scrolls the document to the marker, highlights it, opens the detail. Keyboard: up/down to move, Enter to open.
2.3 **Centre: the quote document** on a slightly lighter surface, pages stacked, with the ghost markers (glow outline on the exact words + small label chip). Selected ghost gets a stronger glow; banished ghosts show a faint green check.
2.4 **Right panel (340px): two tabs**, "Ghost" (details of the selected ghost: what the quote says, why it matters, question, answer form) and "True total" (a clean table: component, state pill, amount in mono, right aligned; footer row "True solo total" showing either the amount or "Pending · N unknown"; TCS row with a small "recoverable" note; the quote headline shown once above as "Quote says ₹1,36,654 per person (2 sharing)" in secondary text).
2.5 **Alerts/toasts** in the SHERPA style, bottom-right: "Ghost banished · Shared-room price · Land package set to ₹1,50,000", "True total ready · ₹2,23,000", auto-dismiss after 5s, aria-live polite.
2.6 **Draft message** opens a right-side drawer with the message text, Copy and Send on WhatsApp.
2.7 Below 1100px: single column with a segmented control "Quote | Ghosts | Total" in the top bar; no horizontal overflow at 360px.

## R3. Séance workspace
3.1 Same top bar ("Séance · Quote A vs Quote B"). A summary strip of 3–4 stat cards: "₹6,325 cheaper per person", "1 vanished", "3 moved", "1 new".
3.2 Below, a clean two-column day-by-day table (Quote A | Quote B) with a left day column; change badges as small pills (Vanished red, Moved amber with "Day 2 → Day 4", Changed teal, New green); unchanged rows in secondary text. The "In short" sentences become a plain card above the table.
3.3 "Ask about this" adds the vanished/moved items to the draft message drawer.

## R4. Landing alignment
4.1 Keep the landing structure and particle ghost hero, but use the same grey scale, Inter for everything except the hero headline, and the same pills and cards so the jump into the app feels like one product.

## R5. Quality
5.1 No logic, data or engine changes; all existing tests stay green; update or replace CSS tests that asserted parchment/stamp classes.
5.2 Keyboard and screen-reader parity with the current app (every ghost reachable, labelled, focus visible).
5.3 prefers-reduced-motion respected; no horizontal overflow at 360px; no console errors; decorative layers pointer-events none.

## R6. SHERPA layout blueprint (follow closely; design language only, no code copied)
Observed in the SHERPA C2 screen (React + Tailwind + Blueprint, dark):
6.1 **Font: Satoshi** (Indian Type Foundry, free licence via Fontshare) everywhere, including numbers; tabular figures for money. Self-host the woff2 files under apps/web/public/fonts/satoshi with the licence file; download them from Fontshare (do not copy from any other repo). Replace Inter in app views and the landing page body. The hero headline may stay Fraunces.
6.2 **Full-bleed main stage**: the quote document fills the centre like SHERPA's map, edge to edge between the left rail and the right panel, on the darkest background (#0E1014), with the pages centred and zoomable (zoom in / zoom out / fit width buttons, bottom-right, stacked 40px square buttons, like the map zoom controls).
6.3 **Floating glass overlays on the stage** (bg #0E1014 at 90% opacity, 1px #1F232B border, 6px radius, 12px text, small padding):
  - top-left: a **legend** card with coloured dots and counts (Costs not priced · Conditions · Claims vs fine print · Banished);
  - top-right: a **status chip** ("Quote A · 6N Japan · 2 adults") and below it a **segmented control** (All · Open · Answered) that filters markers;
  - top-right under that: an **alerts stack**, 320px wide, newest on top: red/amber/green tinted cards with a bold first line ("Claim contradicted", "Ghost banished") and one sentence, auto-fading after 6s (the SHERPA "05:45Z Road closed" card style, with a tinted background, 1px brighter border and an icon);
  - bottom-left: one or two large action buttons (44px high, rounded 8px, icon + label): "Draft message to agency", "Hold a séance".
6.4 **Right panel**: fixed 380px (resizable 320–520px with a drag handle on its left edge), border-left #1F232B, header row 40px with a mono label ("TRUE TOTAL") and small controls; content as a **card list** (each card #1F232B, 8px radius, 12px/16px padding, hover #2C323E). Tabs at the top: "True total" · "Ghost" · "Message".
6.5 **Left rail**: 280px ghost queue like SHERPA's casualty queue: each row a compact card with a coloured status dot, bold short title, secondary one-line wording, and a small pill on the right (Open / Answered / Unclear). Selected row has a teal left border.
6.6 **Top bar**: 48px, wordmark left, breadcrumb ("Quotes / Quote A"), counters as small pills, right-aligned actions (Upload, Compare, Draft message) as compact grey buttons (#2C323E, hover #646A79, white text, 6px radius).
6.7 **Captions-friendly**: the alert cards and status chip text must be large enough to read in a 1280×720 recording (min 13px for alert body, 14px bold titles).
6.8 Mobile (<1100px): stage first, left rail and right panel become bottom sheets toggled by a 3-button bar (Ghosts · Quote · Total).
