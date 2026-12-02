# Ghost Audit power: design

## Overview
One MCP server (`packages/mcp`) exposes the existing engine and extraction pipeline as four tools. A Kiro power (`power/ghost-audit/`, Agent Plugins 1.0.0) packages the server config, steering and a skill. A custom agent (`.kiro/agents/quote-auditor.json`) uses the tools to write an audit report.

```
Kiro / any MCP client
        │ stdio
packages/mcp  ── tools.ts (pure handlers) ── @ghost-fare/engine   (ghosts, totals, diff, message)
        │                                  └─ @ghost-fare/extract (prompt, schema, merge, Gemini call)
        └─ pages.ts (PDF/image → tiles, Node only)
```

## Decisions
1. **Shared logic moves into the engine, not copied.** The ghost-building, answer, total, message and Séance logic currently sits in `apps/web/src/lib/model.ts` and `seance.ts`. It is pure (no DOM), so it moves to `packages/engine/src/session.ts` and `seance.ts`. The two web files become re-export shims, so web imports and tests keep working and no UI changes. Alternative (import from `apps/web` into the MCP package) was rejected: it makes a server depend on an app.
2. **One Gemini caller.** `callGemini`, the retry/fallback and the validate-and-merge step move from `api/extract.ts` into `packages/extract/src/gemini.ts` (`extractFromSlices`). `api/extract.ts` keeps rate limiting, size guards and HTTP, and calls the shared function. The key now goes in the `x-goog-api-key` header, not the URL, so it cannot appear in an error message or URL log.
3. **Handlers are plain functions** returning `{ ok: true, data } | { ok: false, error }`. `server.ts` wraps them: success is `structuredContent` plus a JSON text block; failure is `isError: true`. Nothing throws out of a handler.
4. **Input shape.** `assess_quote`, `diff_quotes` and `draft_agency_message` accept the quote inline (`quote`) or as a local `.json` path (`path`). The path form lets an agent audit a fixture without copying 11 KB of JSON through the model. Inline quotes are validated with the extract package's zod schema.
5. **Answers.** `assess_quote` and `draft_agency_message` accept optional `answers: [{ component, kind: "amount" | "included", rupees? }]`. Rupees are parsed by the engine's `parsePaise`; the server does no arithmetic. A confirmed land amount replaces the shared land rate (engine `applyConfirmedSoloRate`).
6. **Key handling.** Only `process.env.GEMINI_API_KEY` is read. A value that is empty or an unexpanded `${...}` placeholder counts as absent. Any error text is scrubbed of the key before return. The server writes nothing to stdout except protocol messages, and never logs the key.
7. **`extract_quote` input.** Local file path (PDF, PNG, JPG, WebP, max 20 MB, max 8 PDF pages) or base64 (the type is detected from the file's first bytes). Pages are scaled to 825 px wide and cut into 2000 px tiles with 100 px overlap, up to 12 tiles, matching the web app.

## Tool contracts
All money fields are integer paise plus a `formatted` INR string from `formatINR`.

| Tool | Input | Output |
|---|---|---|
| `assess_quote` | `quote` or `path`; optional `answers` | `ghosts[]` (id, label, category, sourceText, reason, question, status, priceAffecting), `components[]` (key, label, state `amount`/`included`/`unknown`, paise, formatted), `total` (`pending` with `missing[]`, or `complete` with paise, formatted, tcs) |
| `diff_quotes` | `quoteA`/`pathA`, `quoteB`/`pathB` | `differencePaise`, `formatted`, `items[]` (removed/moved/changed/added), `summary` (headline, sentences), `questions[]` |
| `extract_quote` | `path` or `base64` + `mimeType` | structured quote (same shape as `fixtures/quote-a.json`). Without a key: error naming `GEMINI_API_KEY` and pointing to `assess_quote` |
| `draft_agency_message` | `quote` or `path`; optional `answers` | `message` (string or null), `questionCount`, `note` when nothing is open |

## Error handling
Zod validation failure, unreadable file, wrong extension, oversized input, missing key, Gemini failure: each returns `isError` with a one-line reason. Unexpected exceptions are caught in the wrapper and returned as a generic error (no stack, no env).

## Power layout (`power/ghost-audit/`)
`plugin.json`, `mcp.json`, `README.md`, `dev.kiro/INSTRUCTIONS.md`, `dev.kiro/steering/quote-audit-rules.md`, `skills/audit-quote/SKILL.md`. `mcp.json` runs `node ${PLUGIN_ROOT}/../../packages/mcp/dist/index.js` with `env.GEMINI_API_KEY = "${GEMINI_API_KEY}"`. This works from a clone after `npm install && npm run build`; a power copied out of the repo needs the server path edited (documented in the README).

## Agent (`.kiro/agents/quote-auditor.json`)
- Tools: `@ghost-audit` MCP tools (the three offline tools allowed; `extract_quote` available but not auto-allowed), `read`, `write`.
- `write` allowed only on `audits/**`. `read` allowed on `fixtures/**`, `audits/**`, `power/**`. No shell.
- Prompt follows the steering rules: unknown is never zero, no maths by the model, calm tone, no accusations. It must call `assess_quote`, list every ghost with source wording, state the total as pending with the missing components, and write `audits/<quote-name>-audit.md`.

## Testing
- `packages/mcp/test/tools.test.ts`: handlers against `fixtures/quote-a.json` and `quote-b.json` (golden ghosts G1, G2, G4–G11; diff 632500 paise and the Hotel → Station car; extract without key; bad input).
- `packages/mcp/test/server.test.ts`: SDK `Client` over `InMemoryTransport` lists exactly 4 tools and calls each; bad input returns a tool error.
- `packages/mcp/test/properties.test.ts` (fast-check): a total is `complete` only when every component has an answer; unanswered components are always listed as missing and never counted as zero; no output contains the key.
- Manual: the built server started over stdio lists 4 tools; one non-interactive `kiro-cli` run of `quote-auditor`, log saved to `docs/kiro-sessions/10b-quote-auditor-run.log`.

## Non-goals
No new pricing rules, no UI changes, no network calls except `extract_quote`.
