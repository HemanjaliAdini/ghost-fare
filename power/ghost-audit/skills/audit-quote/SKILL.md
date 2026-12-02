---
name: audit-quote
description: Audit a travel package quote with the Ghost Audit tools. Use when the user has a travel quote (PDF, image, structured JSON or pasted text) and wants to know the real cost, hidden or unpriced items, or what to ask the agency.
---

# Audit a travel quote

Follow these steps in order. Use the `ghost-audit` MCP tools. Do not calculate anything yourself.

## 1. Extract
- If the user has a PDF or image, call `extract_quote` with `path`. If it returns an error about `GEMINI_API_KEY`, tell the user the key is not set and ask for a structured quote instead. Do not ask the user to paste the key into the chat.
- If the user pasted text, ask for the structured quote or the file. Do not invent one.
- If the user already has a structured quote (a `.json` file in the shape of `fixtures/quote-a.json`), go to step 2.

## 2. Assess
- Call `assess_quote` with `quote` or `path`.
- Report every ghost: its text label, category, the exact source wording, why it matters, and the question that resolves it.
- Report the components and their state (amount, included, unknown).
- Report the total exactly as returned. If it is `pending`, say "pending" and list the missing components. Never write a rupee total for a pending quote, and never treat an unknown as ₹0.
- Show TCS separately, as recoverable when the traveller files their income tax return.

## 3. Draft the message
- Call `draft_agency_message` with the same quote. Give the user the message as returned.
- When the agency replies, call `assess_quote` again with `answers` (component, kind, rupees) to get the true total.

## Comparing two quotes
Call `diff_quotes` with both. Report the difference as given (it is the gap between two shared-room headline prices, not a solo price) and what vanished or moved. Rank two offers only if both totals are complete and cover the same components.

## Tone
Calm and specific. Describe what the quote says and leaves unpriced. Never say an agency is lying or cheating.
