import { describe, it, expect, vi, afterEach } from 'vitest';
import fc from 'fast-check';
import { assessQuote, extractQuote } from '../src/tools.js';
import { scrubKey } from '@ghost-fare/extract';

const A = 'fixtures/quote-a.json';

interface Out {
  components: Array<{ key: string; state: string; paise?: number }>;
  total: { status: string; missing?: Array<{ key: string }>; paise?: number };
}
const run = async (answers: unknown[]): Promise<Out> => {
  const r = (await assessQuote({ path: A, answers: answers as never })) as { ok: boolean; data: Out };
  expect(r.ok).toBe(true);
  return r.data;
};

const KEYS = ['land', 'gst', 'tcs', 'visa', 'airfare', 'tickets'] as const;

const answerArb = fc.record({
  component: fc.constantFrom(...KEYS),
  kind: fc.constantFrom('amount' as const, 'included' as const),
  rupees: fc.integer({ min: 0, max: 5_000_000 }).map(String),
});

describe('properties: rules 1, 2, 4 and 8 through the tool', () => {
  it('total is complete only when every component is answered; unanswered ones are listed, never zero', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(answerArb, { maxLength: 10 }), async (answers) => {
        const out = await run(answers);
        const answered = new Set<string>(answers.map((a) => a.component));
        const unanswered = out.components.filter((c) => !answered.has(c.key));
        for (const c of unanswered) {
          expect(c.state).toBe('unknown');
          expect(c.paise).toBeUndefined();
        }
        if (unanswered.length > 0) {
          expect(out.total.status).toBe('pending');
          expect(out.total.paise).toBeUndefined();
          expect(out.total.missing?.map((m) => m.key).sort()).toEqual(unanswered.map((c) => c.key).sort());
        } else {
          expect(out.total.status).toBe('complete');
        }
      }),
      { numRuns: 60 },
    );
  });

  it('a complete total is integer paise equal to the sum of the final answers, each counted once', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(fc.integer({ min: 0, max: 1_000_000 }), { minLength: 6, maxLength: 6 }),
        async (rupees) => {
          const answers = KEYS.map((k, i) => ({ component: k, kind: 'amount', rupees: String(rupees[i]) }));
          // Answering visa twice: the later answer replaces the earlier one, it is not added.
          const out = await run([{ component: 'visa', kind: 'amount', rupees: '1' }, ...answers]);
          expect(out.total.status).toBe('complete');
          expect(Number.isInteger(out.total.paise)).toBe(true);
          expect(out.total.paise).toBe(rupees.reduce((s, r) => s + r * 100, 0));
        },
      ),
      { numRuns: 40 },
    );
  });
});

describe('the key never leaks', () => {
  const SECRET = 'test-secret-value-0123456789';
  afterEach(() => vi.unstubAllGlobals());

  it('scrubKey removes every occurrence', () => {
    fc.assert(
      fc.property(fc.string(), fc.string({ minLength: 8 }), (noise, key) => {
        const out = scrubKey(`${noise}${key}${noise}${key}`, key);
        expect(out.includes(key)).toBe(false);
      }),
    );
  });

  it('an API failure that echoes the key returns an error without it, and sends it in a header', async () => {
    const calls: Array<{ url: string; headers: Record<string, string> }> = [];
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init: { headers: Record<string, string> }) => {
        calls.push({ url: String(url), headers: init.headers });
        return new Response(`bad key ${SECRET}`, { status: 400 });
      }),
    );
    // A 1x1 PNG.
    const png =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    const r = await extractQuote({ base64: png }, { GEMINI_API_KEY: SECRET });
    expect(r.ok).toBe(false);
    expect(JSON.stringify(r)).not.toContain(SECRET);
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) {
      expect(c.url).not.toContain(SECRET);
      expect(c.headers['x-goog-api-key']).toBe(SECRET);
    }
  });
});
