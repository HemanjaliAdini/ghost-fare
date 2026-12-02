/**
 * server.ts – builds the MCP server and registers the four tools.
 * Handlers live in tools.ts; this file only adapts results to MCP.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { assessShape, diffShape, draftShape, extractShape } from './schemas.js';
import { assessQuote, diffQuotes, draftAgencyMessage, extractQuote } from './tools.js';
import type { Result } from './tools.js';

export const SERVER_NAME = 'ghost-audit';
export const SERVER_VERSION = '0.0.1';

async function respond(run: () => Promise<Result<unknown>>): Promise<CallToolResult> {
  try {
    const r = await run();
    if (!r.ok) return { isError: true, content: [{ type: 'text', text: r.error }] };
    return {
      content: [{ type: 'text', text: JSON.stringify(r.data, null, 2) }],
      structuredContent: r.data as Record<string, unknown>,
    };
  } catch {
    return { isError: true, content: [{ type: 'text', text: 'The tool failed unexpectedly. No result was produced.' }] };
  }
}

export function createServer(): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  const readOnly = { readOnlyHint: true, destructiveHint: false, idempotentHint: true } as const;

  server.registerTool(
    'assess_quote',
    {
      title: 'Assess a quote',
      description:
        'Find the ghosts (costs and conditions with no confirmed price) in a structured travel quote and compute the true solo total. ' +
        'Returns ghosts with source wording, reason and the question to ask; each component as amount, included or unknown; ' +
        'and the total, which is "pending" with the missing components until every component is confirmed. Amounts are integer paise plus formatted INR. ' +
        'Give the quote inline ("quote") or as a .json file ("path"). Optional "answers" are the agency\'s confirmed replies.',
      inputSchema: assessShape,
      annotations: { ...readOnly, openWorldHint: false },
    },
    (input) => respond(() => assessQuote(input)),
  );

  server.registerTool(
    'diff_quotes',
    {
      title: 'Compare two versions of a quote',
      description:
        'Compare two structured quotes. Returns removed, moved, changed and added itinerary items, the headline price difference in paise ' +
        '(positive means Quote B is cheaper), a plain-English summary and one question per vanished or moved item.',
      inputSchema: diffShape,
      annotations: { ...readOnly, openWorldHint: false },
    },
    (input) => respond(() => diffQuotes(input)),
  );

  server.registerTool(
    'extract_quote',
    {
      title: 'Extract a quote from a PDF or image',
      description:
        'Read a PDF or image of a quote with the vision model and return a structured quote. Needs the GEMINI_API_KEY environment variable ' +
        'and sends the pages to the Gemini API. Without the key it returns an error; use assess_quote on an already-structured quote instead.',
      inputSchema: extractShape,
      annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    },
    (input) => respond(() => extractQuote(input)),
  );

  server.registerTool(
    'draft_agency_message',
    {
      title: 'Draft a message to the agency',
      description:
        'Draft a short, polite message that lists only the open, price-affecting ghosts of a structured quote, one question each. ' +
        'Optional "answers" remove the questions the agency has already answered.',
      inputSchema: draftShape,
      annotations: { ...readOnly, openWorldHint: false },
    },
    (input) => respond(() => draftAgencyMessage(input)),
  );

  return server;
}
