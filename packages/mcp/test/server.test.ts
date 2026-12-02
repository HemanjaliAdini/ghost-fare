import { describe, it, expect, afterAll } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createServer } from '../src/server.js';

const server = createServer();
const client = new Client({ name: 'test', version: '1.0.0' });
const [ct, st] = InMemoryTransport.createLinkedPair();
await Promise.all([server.connect(st), client.connect(ct)]);
afterAll(async () => {
  await client.close();
});

const text = (r: unknown): string => ((r as { content: Array<{ text: string }> }).content[0]?.text ?? '');

describe('MCP server', () => {
  it('lists exactly 4 tools', async () => {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name).sort()).toEqual(['assess_quote', 'diff_quotes', 'draft_agency_message', 'extract_quote']);
    for (const t of tools) expect(t.description?.length).toBeGreaterThan(40);
  });

  it('assess_quote returns structured output', async () => {
    const r = await client.callTool({ name: 'assess_quote', arguments: { path: 'fixtures/quote-a.json' } });
    expect(r.isError).toBeFalsy();
    const s = r.structuredContent as { total: { status: string }; ghosts: unknown[] };
    expect(s.total.status).toBe('pending');
    expect(s.ghosts.length).toBeGreaterThan(10);
  });

  it('diff_quotes returns 632500 paise', async () => {
    const r = await client.callTool({
      name: 'diff_quotes',
      arguments: { pathA: 'fixtures/quote-a.json', pathB: 'fixtures/quote-b.json' },
    });
    expect((r.structuredContent as { differencePaise: number }).differencePaise).toBe(632500);
  });

  it('draft_agency_message returns a message', async () => {
    const r = await client.callTool({ name: 'draft_agency_message', arguments: { path: 'fixtures/quote-a.json' } });
    expect((r.structuredContent as { message: string }).message).toContain('Hello');
  });

  it('extract_quote without a key is a clear tool error', async () => {
    const saved = process.env['GEMINI_API_KEY'];
    delete process.env['GEMINI_API_KEY'];
    try {
      const r = await client.callTool({ name: 'extract_quote', arguments: { path: 'fixtures/quote-a.json' } });
      expect(r.isError).toBe(true);
      expect(text(r)).toContain('GEMINI_API_KEY');
      expect(text(r)).toContain('assess_quote');
    } finally {
      if (saved !== undefined) process.env['GEMINI_API_KEY'] = saved;
    }
  });

  it('bad input is a tool error, not a crash', async () => {
    for (const args of [{}, { path: 5 }, { quote: 'text' }, { path: '/does/not/exist.json' }, { path: 'a.json', quote: {} }]) {
      const r = await client.callTool({ name: 'assess_quote', arguments: args as never });
      expect(r.isError).toBe(true);
    }
    const unknown = await client.callTool({ name: 'nope', arguments: {} }).catch((e: unknown) => e);
    expect(unknown).toBeDefined();
    const still = await client.callTool({ name: 'assess_quote', arguments: { path: 'fixtures/quote-a.json' } });
    expect(still.isError).toBeFalsy();
  });
});
