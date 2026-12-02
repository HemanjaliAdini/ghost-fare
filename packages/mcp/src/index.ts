#!/usr/bin/env node
/**
 * Ghost Audit MCP server, stdio transport.
 * stdout carries protocol messages only. Nothing is logged except a start-up
 * failure line on stderr, and no log line ever includes environment values.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createServer } from './server.js';

async function main(): Promise<void> {
  const server = createServer();
  await server.connect(new StdioServerTransport());
}

main().catch(() => {
  process.stderr.write('ghost-audit: the server failed to start.\n');
  process.exit(1);
});
