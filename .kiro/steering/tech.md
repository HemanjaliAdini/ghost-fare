---
inclusion: always
---

# Tech stack and structure

- **Language:** TypeScript (strict). Node 20+.
- **Layout (npm workspaces):**
  - `packages/engine`: pure pricing engine, ghost model, quote diff. No I/O, no network. Shared by everything else.
  - `apps/web`: Vite + vanilla TypeScript front end. No UI framework. pdf.js renders PDFs to canvas in the browser.
  - `api/`: Vercel serverless functions. Only place that holds the vision-model API key.
  - `packages/mcp-server`: MCP server (`@modelcontextprotocol/sdk`, stdio) exposing the engine as tools.
  - `fixtures/`: anonymised sample quotes and cached extraction results.
- **Tests:** Vitest for unit tests, fast-check for property-based tests. Every rule in `pricing-rules.md` has a property test.
- **Vision model:** Gemini Flash via the Gemini API, structured JSON output. Tall pages are sliced into overlapping tiles before sending.
- **Demo safety:** sample quotes load cached extraction JSON from `fixtures/` and make zero API calls. Live uploads are rate-limited.
- **Licence:** MIT.
- **Dependencies:** keep them few. Prefer the standard library. Each new dependency needs a one-line reason in the README.
- **Secrets:** never write API keys into source, fixtures, logs or tests. Read them from environment variables only.
