# Ghost Fare
Open index.html in a browser. Compare two solo travel quotes in INR. Edit either offer, enter confirmed amounts, or draft a question for an operator. An empty field means unknown. Zero means included or explicitly free. Values are kept in memory for the current page only.
  
Run the pricing checks with `node tests.js`. The two quotes are fictional.
  
## Development record
Codex created the initial interface, pricing prototype and requirements. Kiro CLI read the requirements and implemented the accessible offer editor, occupancy changes and the initial regression suite. During review, we corrected a tie-test fixture and allowed an explicitly confirmed solo price to equal the shared price. The project uses Kiro at development time.

## Web app (apps/web)
`npm install`, then `npm run dev` (http://localhost:5173), `npm run build`, `npm run preview`. `npm test` runs the engine, extraction, golden and web tests.
Anonymised sample pages are rebuilt with `npm run build:samples` (local OCR, no API calls).

Dependencies added for the web app:
- `pdfjs-dist`: renders uploaded PDFs to canvas in the browser.
- `tesseract.js`: finds word boxes so ghosts sit on the exact wording (also used by the sample-page script).
- `@napi-rs/canvas`: draws the neutral "Agency" blocks in the sample-page script.
- `@types/node` (dev): Node types for `api/`, `scripts/` and `vitest.config.ts` so `npm run typecheck` passes.
- `@vercel/node` (dev): request and response types for `api/extract.ts`.

Self-hosted fonts (OFL, no runtime CDN), added for the visual redesign:
- `@fontsource-variable/fraunces`: display headings, with the SOFT and WONK axes.
- `@fontsource-variable/newsreader`: body text.
- `@fontsource/ibm-plex-mono`: every money amount, with tabular numbers.

Deep links: `#scan=a`, `#scan=b` and `#seance` open the Quote A scan, the Quote B scan and the Quote Séance directly.

## Ghost Audit power (packages/mcp, power/ghost-audit)
A stdio MCP server with four tools (`extract_quote`, `assess_quote`, `diff_quotes`, `draft_agency_message`) that reuses `packages/engine` and `packages/extract`. `npm install && npm run build`, then see `power/ghost-audit/README.md` to add it to Kiro. `kiro-cli chat --agent quote-auditor` runs the audit agent (writes reports to `audits/`). `extract_quote` needs `GEMINI_API_KEY` in the environment; the other tools work without it.

Dependencies added for the MCP server:
- `@modelcontextprotocol/sdk`: the MCP server and in-process test client.
- `pdfjs-dist` and `@napi-rs/canvas` (already used elsewhere): render PDF and image pages to tiles in Node for `extract_quote`.

The session and Séance logic (`model.ts`, `seance.ts`) now lives in `packages/engine` so the web app and the MCP server share it. The Gemini call moved from `api/extract.ts` to `packages/extract/src/gemini.ts`; the key is sent in a header, not the URL.


## Deploy
One Vercel project serves the web app (`apps/web/dist`, built by the root `npm run build`) and the function `api/extract.ts` at `/api/extract` (Node 20+, `maxDuration` 60 s). Import the repo with the root as the project directory; `vercel.json` sets the rest.

Environment variables (Production):
- `GEMINI_API_KEY`: the Gemini key. If it is missing, `/api/extract` returns `fallback: true` and the UI uses the sample.
- `EXTRACT_DAILY_CAP`: most live extraction requests per UTC day (default `200`). One upload is sent as 2 to 3 batch requests of JPEG slices, each under 3.5 MB, and each batch counts once. Beyond it the API returns `fallback: true` with a friendly message. Also in place: 20 requests per minute per IP and a 4 MB body limit. The counters live in function memory, so they are per warm instance and approximate. Set a budget alert on the Gemini key as the hard limit.
