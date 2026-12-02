# Ghost Audit power: tasks

- [x] 1. Move pure session and Séance logic from `apps/web/src/lib` into `packages/engine/src` (`session.ts`, `seance.ts`); leave re-export shims in the web app; export from the engine index.
- [x] 2. Add `packages/extract/src/gemini.ts` (`extractFromSlices`, key in header); make `api/extract.ts` use it.
- [x] 3. Fix `@ghost-fare/engine` package entry points so Node can import the built package.
- [x] 4. Scaffold `packages/mcp` (package.json, tsconfig, project reference, root build/typecheck wiring, vitest aliases); install `@modelcontextprotocol/sdk`.
- [x] 5. Implement `schemas.ts`, `tools.ts` (assess_quote, diff_quotes, draft_agency_message, extract_quote) and `pages.ts`.
- [x] 6. Implement `server.ts` and the stdio entry `index.ts`.
- [x] 7. Tests: tools against golden fixtures, server over in-memory transport (4 tools), property tests, key never leaked.
- [x] 8. Create `power/ghost-audit/` (plugin.json, mcp.json, README, INSTRUCTIONS, steering, skill).
- [x] 9. Create `.kiro/agents/quote-auditor.json`.
- [x] 10. Update README (dependencies, power, MCP).
- [x] 11. Run `npm test`, `npm run typecheck`, `npm run build`; verify the built server lists 4 tools over stdio.
- [x] 12. Run `quote-auditor` once non-interactively on `fixtures/quote-a.json`; save log to `docs/kiro-sessions/10b-quote-auditor-run.log`; report in `audits/`.
- [x] 13. Tick tasks and summarise, including anything not done.
