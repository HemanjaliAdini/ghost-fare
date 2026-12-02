# Ghost Audit

Ghost Audit finds what a travel package quote does not price. It reads a quote, marks each "ghost" (a cost or condition with no confirmed amount) on the exact wording, and gives the true solo total, or "pending" with the list of what is missing. The numbers come from a deterministic pricing engine. The model never does the maths.

## Tools

| Tool | Use it to |
|---|---|
| `extract_quote` | Read a PDF or image of a quote into a structured quote. Needs `GEMINI_API_KEY`. |
| `assess_quote` | List the ghosts, the components and the total (a number or "pending"). |
| `diff_quotes` | Compare two versions of a quote: what vanished, moved or changed, and the price gap. |
| `draft_agency_message` | Write one polite message with a question for each open, price-affecting ghost. |

Amounts are integer paise plus a formatted INR string such as ₹1,30,329.

## Audit a quote in 3 steps

1. **Get a structured quote.** If you have a PDF or image, call `extract_quote` with its path (this sends the pages to the Gemini API and needs `GEMINI_API_KEY`). If you already have a structured quote such as `fixtures/quote-a.json`, skip this step.
2. **Assess it.** Call `assess_quote` with the quote (or its `.json` path). Report each ghost with its source wording and reason. State the total as returned: a number only when it is complete, otherwise "pending" and the missing components.
3. **Ask the agency.** Call `draft_agency_message`. When the agency replies, call `assess_quote` again with `answers` to see the true total.

## Tone

Describe what the document says and what it leaves unpriced. Never say an agency is lying or cheating.
