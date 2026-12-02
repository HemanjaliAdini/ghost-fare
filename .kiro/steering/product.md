---
inclusion: always
---

# Ghost Fare: product

Ghost Fare helps a traveller find out what a travel package quote will really cost them before they pay.

## Who it is for
A solo traveller (first case: Chennai to Japan) who receives package quotes from an agency as image-only PDFs. The quotes are priced for two adults sharing, leave items unpriced, and say "No hidden costs".

## Two deliverables
1. **Ghost Fare app**: upload a quote and ghosts appear on the exact wording that hides a cost. Compare two versions of a quote to see what vanished when the price dropped. Draft one question to the agency. Enter the reply and the true total appears.
2. **Ghost Audit power**: a reusable Kiro power (MCP server + steering + quote-auditor agent) that lets any developer audit quotes inside Kiro.

## What a "ghost" is
A cost or condition that affects what the traveller pays but has no confirmed price in the quote. Every ghost carries:
- the exact source wording (quote text) and where it is on the page,
- a category (see `pricing-rules.md`),
- a plain-language reason it matters,
- the question that would resolve it,
- status: `open`, `answered`, or `confirmed-included`.

## Tone
Calm, specific, never accusatory. We describe what the document says and what it leaves unpriced. We never say an agency is lying or cheating.

## Privacy and trademarks
Demo material is anonymised: no agency names, logos, phone numbers, staff names or traveller names. Call it "a Chennai travel agency".

## Accessibility
Every ghost has a text label, not just an icon. Everything works with keyboard only and on a 360px-wide screen. Respect `prefers-reduced-motion`.

## Privacy of the real quotes
- Never write the real agency's name, staff names, phone numbers or URLs into any file, test, log or shell command. Refer to the agency only as "the agency" or `<agency>`. To check for leaks, derive brand tokens at runtime (as `scripts/build-sample-pages.ts` does) and never print them.
