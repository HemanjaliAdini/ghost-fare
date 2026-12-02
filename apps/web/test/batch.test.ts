import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  planBatches, bodyBytes, mergeBatchResults, extractInBatches, MAX_BODY_BYTES, type BatchOutcome,
} from '../src/lib/batch.js';
import { mergeSliceResults } from '../../../packages/extract/src/merge.js';
import type { RawSliceResult } from '../../../packages/extract/src/types.js';
import type { Extraction } from '../src/lib/model.js';

const fixture = (n: string): RawSliceResult & { merged?: boolean } =>
  JSON.parse(readFileSync(fileURLToPath(new URL(`../../../fixtures/${n}.json`, import.meta.url)), 'utf8'));

describe('planBatches', () => {
  it('8 synthetic tiles of ~600 KB: every body is under the limit, order is kept, nothing is lost', () => {
    const tiles = Array.from({ length: 8 }, (_, i) => String.fromCharCode(65 + i).repeat(600_000));
    const batches = planBatches(tiles);
    expect(batches.length).toBeGreaterThan(1);
    for (const b of batches) expect(bodyBytes(b.slices)).toBeLessThanOrEqual(MAX_BODY_BYTES);
    expect(batches.flatMap((b) => b.slices)).toEqual(tiles);
    batches.reduce((start, b) => {
      expect(b.start).toBe(start);
      return start + b.slices.length;
    }, 0);
  });

  it('property: any sizes keep each multi-slice body under the limit and cover all slices in order', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 2_000_000 }), { minLength: 1, maxLength: 12 }), (sizes) => {
        const tiles = sizes.map((n, i) => String(i % 10).repeat(n));
        const batches = planBatches(tiles);
        expect(batches.flatMap((b) => b.slices)).toEqual(tiles);
        for (const b of batches) if (b.slices.length > 1) expect(bodyBytes(b.slices)).toBeLessThanOrEqual(MAX_BODY_BYTES);
      }),
      { numRuns: 50 },
    );
  });

  it('one slice over the limit travels alone', () => {
    const batches = planBatches(['a'.repeat(100), 'b'.repeat(500), 'c'.repeat(100)], 300);
    expect(batches.map((b) => b.slices.length)).toEqual([1, 1, 1]);
  });
});

/** Split a merged fixture into per-tile raw results, with each tile also repeating the previous tile's last items (overlap). */
function perTile(fx: RawSliceResult): RawSliceResult[] {
  const max = Math.max(
    0,
    ...fx.pricedLines.map((l) => l.sliceIndex),
    ...fx.itinerary.map((i) => i.sliceIndex),
    ...fx.candidateGhosts.map((g) => g.sliceIndex),
  );
  const empty = { exclusions: [], cancellation: [], surcharges: [], standardCheckInTime: null, standardCheckOutTime: null };
  const tiles: RawSliceResult[] = [];
  for (let s = 0; s <= max; s++) {
    const own = <T extends { sliceIndex: number }>(xs: T[]): T[] => xs.filter((x) => x.sliceIndex === s);
    const prev = <T extends { sliceIndex: number }>(xs: T[]): T[] =>
      xs.filter((x) => x.sliceIndex === s - 1).slice(-1).map((x) => ({ ...x, sliceIndex: s }));
    tiles.push({
      header: fx.header,
      pricedLines: [...prev(fx.pricedLines), ...own(fx.pricedLines)],
      itinerary: [...prev(fx.itinerary), ...own(fx.itinerary)],
      terms: s === 0 ? fx.terms : empty,
      marketingClaims: s === 0 ? fx.marketingClaims : [],
      candidateGhosts: [...prev(fx.candidateGhosts), ...own(fx.candidateGhosts)],
    });
  }
  return tiles;
}

describe('merging batch results', () => {
  for (const name of ['quote-a', 'quote-b']) {
    it(`${name}: batched merge equals the single-call merge for every split point`, () => {
      const tiles = perTile(fixture(name));
      expect(tiles.length).toBeGreaterThan(1);
      const single = mergeSliceResults(tiles);
      for (let cut = 1; cut < tiles.length; cut++) {
        // The server stamps tile numbers relative to its batch.
        const rel = (ts: RawSliceResult[], start: number): RawSliceResult[] =>
          ts.map((t) => ({
            ...t,
            pricedLines: t.pricedLines.map((l) => ({ ...l, sliceIndex: l.sliceIndex - start })),
            itinerary: t.itinerary.map((i) => ({ ...i, sliceIndex: i.sliceIndex - start })),
            candidateGhosts: t.candidateGhosts.map((g) => ({ ...g, sliceIndex: g.sliceIndex - start })),
          }));
        const a = mergeSliceResults(rel(tiles.slice(0, cut), 0));
        const b = mergeSliceResults(rel(tiles.slice(cut), cut));
        const batched = mergeBatchResults([
          { start: cut, result: b as unknown as Extraction },
          { start: 0, result: a as unknown as Extraction },
        ]);
        expect(batched).toEqual(single);
      }
    });
  }
});

describe('extractInBatches', () => {
  const ex = (tag: string): Extraction =>
    ({
      header: { travellers: '', roomType: '', duration: '', inclusions: [], headline: tag },
      pricedLines: [], itinerary: [], marketingClaims: [], candidateGhosts: [],
      terms: { exclusions: [], cancellation: [], surcharges: [], standardCheckInTime: null, standardCheckOutTime: null },
    }) as unknown as Extraction;
  const tiles = ['a'.repeat(400), 'b'.repeat(400), 'c'.repeat(400)];
  const opts = { maxBytes: 600, retryDelayMs: 0 };

  it('reports progress per batch', async () => {
    const msgs: string[] = [];
    const out = await extractInBatches(tiles, async () => ({ ok: true, result: ex('x') }), (m) => msgs.push(m), opts);
    expect(out.ok).toBe(true);
    expect(msgs[0]).toBe('Reading page 1 of 3…');
    expect(msgs).toContain('Reading page 3 of 3…');
  });

  it('retries a failed batch once and then succeeds', async () => {
    let calls = 0;
    const post = async (): Promise<BatchOutcome> =>
      ++calls === 2 ? { ok: false, reason: 'x', retryable: true } : { ok: true, result: ex('x') };
    const out = await extractInBatches(tiles, post, () => {}, { ...opts, concurrency: 1 });
    expect(out.ok).toBe(true);
    expect(calls).toBe(4);
  });

  it('falls back with the reason when a batch fails twice', async () => {
    let calls = 0;
    const post = async (): Promise<BatchOutcome> => {
      calls++;
      return { ok: false, reason: 'busy', retryable: true };
    };
    const out = await extractInBatches(tiles, post, () => {}, { ...opts, concurrency: 1 });
    expect(out).toEqual({ ok: false, reason: 'busy' });
    expect(calls).toBe(2);
  });
});
