# Ghost Audit power: requirements

## Purpose
Package Ghost Fare's audit as a reusable Kiro power, so anyone can audit a travel quote from inside Kiro, and so other apps can reuse the same engine. The web app is one client of this kit; the power is another.

## Users
- A traveller or travel-desk worker using Kiro who has a quote (PDF, image, or pasted text) and wants to know the real cost.
- A developer building another app on top of the Ghost Fare engine.

## R1. MCP server (`packages/mcp`)
1.1 A stdio MCP server built with `@modelcontextprotocol/sdk`, written in TypeScript, runnable with `node` after build (and with `npx` from the repo).
1.2 Tools:
- `assess_quote`: input is a structured quote (the same shape as `fixtures/quote-a.json`, or an extraction result). Output: ghosts (id, label, category, source wording, why it matters, question for the agency), the components and their state (known amount, included, or unknown), and the true solo total or "pending" with the list of missing components. All amounts in integer paise plus a formatted INR string.
- `diff_quotes`: input is two structured quotes. Output: the engine's diff (removed / moved / changed / new items), headline difference in paise, and the plain-English summary used by the Séance view.
- `extract_quote`: input is a local file path (PDF or image) or base64. Calls the same extraction pipeline as `api/extract` and returns the structured quote. Needs `GEMINI_API_KEY` from the environment; when it is absent, it returns a clear error saying so and suggests using `assess_quote` on an already-structured quote. It must never print or log the key.
- `draft_agency_message`: input is a structured quote plus optional answers. Output: the short polite message listing only open price-affecting ghosts (same as the web app).
1.3 The server reuses `packages/engine` and `packages/extract`; no pricing logic is duplicated. The AI never does maths, as in the steering rules.
1.4 Input is validated (zod or the SDK's schema support). Bad input returns a tool error, never a crash.
1.5 Tests: call each tool in-process against the golden fixtures. `assess_quote` on Quote A returns the golden ghosts G1, G2 and G4–G11. `diff_quotes` returns 632500 paise and the vanished Hotel → Station car. `extract_quote` without a key returns the clear error.

## R2. Kiro power (`power/ghost-audit/`)
2.1 Uses the current Agent Plugins format:
- `plugin.json` with `$schema` (https://agent-plugins.org/schemas/1.0.0/plugin.schema.json), `name` ("ghost-audit"), `version`, `description`, `author` ({ name }), `keywords` (e.g. "travel quote", "hidden costs", "itinerary", "package tour", "quote audit"), `license` "MIT".
- `mcp.json` with `$schema` (https://agent-plugins.org/schemas/1.0.0/mcp.schema.json) declaring the stdio server. Secrets only through `${GEMINI_API_KEY}`.
- `dev.kiro/INSTRUCTIONS.md`: what the power does, the tools, and a 3-step "audit a quote" walkthrough.
- `dev.kiro/steering/quote-audit-rules.md`: the core pricing rules (unknown is never ₹0, never halve a shared price, count once, compare like with like, TCS shown as recoverable, integer paise, the AI never does maths).
- `skills/audit-quote/SKILL.md`: a skill that guides the agent through extract → assess → draft message.
2.2 A `README.md` in `power/ghost-audit/` with install steps (Kiro IDE: Powers panel → Add Custom Power → Import power from a folder, or from the public repo URL), plus the CLI note.
2.3 The power works from a fresh clone after `npm install && npm run build`.

## R3. Custom agent
3.1 `.kiro/agents/quote-auditor.json`: a custom agent that uses the Ghost Audit MCP server tools, is read-only on the filesystem except for writing an audit report to `audits/`, and whose prompt follows the steering rules.
3.2 Running `kiro-cli chat --agent quote-auditor` on `fixtures/quote-a.json` must produce an audit report that lists the ghosts and says the total is pending. Save one such run's log in `docs/kiro-sessions/` as evidence.

## R4. Non-goals
- No new pricing rules. No UI changes. No network calls except `extract_quote`.

## Acceptance
- `npm test`, `npm run typecheck` and `npm run build` pass.
- The MCP server starts and lists 4 tools (verify with a small script or the SDK client in a test).
- The quote-auditor run log exists in `docs/kiro-sessions/`.
