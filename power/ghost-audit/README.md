# Ghost Audit power

Audit a travel package quote from inside Kiro. Ghost Audit marks the costs and conditions that have no confirmed price, and gives the true solo total, or "pending" with the list of what is missing.

It contains:
- an MCP server with four tools: `extract_quote`, `assess_quote`, `diff_quotes`, `draft_agency_message` (source: `packages/mcp`)
- steering with the pricing rules (`dev.kiro/steering/quote-audit-rules.md`)
- a skill, `audit-quote`, that walks the agent through extract, assess, and message
- a short guide (`dev.kiro/INSTRUCTIONS.md`)

The format is [Agent Plugins](https://agent-plugins.org) 1.0.0.

## Install

1. Clone the repository and build the server:
   ```
   npm install && npm run build
   ```
2. Add the power.
   - **Kiro IDE:** open the Powers panel, choose **Add Custom Power**, then **Import power from a folder** and pick `power/ghost-audit`. Or import from the public repository URL.
   - **Kiro CLI:** run `kiro-cli chat` inside the cloned repository. The power's server is also declared for the CLI by the `quote-auditor` agent (`.kiro/agents/quote-auditor.json`): `kiro-cli chat --agent quote-auditor`.
3. Optional: set `GEMINI_API_KEY` in the environment that starts Kiro, to read PDFs and images with `extract_quote`. Without it, `assess_quote`, `diff_quotes` and `draft_agency_message` still work on structured quotes such as `fixtures/quote-a.json`. Never paste the key into a chat or a file.

`mcp.json` starts the server with `node ${PLUGIN_ROOT}/../../packages/mcp/dist/index.js`, so the power works from a fresh clone. If you copy `power/ghost-audit` elsewhere, edit that path to point at `packages/mcp/dist/index.js` in your clone.

## Try it

Ask: "Audit fixtures/quote-a.json." The agent lists the ghosts with their source wording and says the total is pending, with the missing components.

## Privacy

`extract_quote` sends the pages of the file you give it to the Gemini API. The other three tools make no network calls.

Licence: MIT.
