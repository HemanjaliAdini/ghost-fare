/**
 * batch.ts – send slices to /api/extract in several small requests.
 *
 * Vercel rejects request bodies over 4.5 MB, so slices go in batches whose
 * serialized JSON stays under MAX_BODY_BYTES. Each batch is retried once.
 * Batch results are merged with the same merge the server uses per tile
 * (@ghost-fare/extract merge.ts: it imports types only, so no server code
 * reaches the browser bundle).
 *
 * No DOM access here, so it is unit-testable in Node.
 */
import { mergeSliceResults } from '../../../../packages/extract/src/merge.js';
import type { RawSliceResult } from '../../../../packages/extract/src/types.js';
import type { Extraction } from './model.js';

/** Measured JSON body limit per request. Vercel's own limit is 4.5 MB. */
export const MAX_BODY_BYTES = 3.5 * 1024 * 1024;
export const BATCH_CONCURRENCY = 2;
const RETRY_DELAY_MS = 1000;

const encoder = new TextEncoder();
// {"slices":[ … ]}
const BODY_FIXED_BYTES = encoder.encode('{"slices":[]}').length;

/** Exact size in bytes of JSON.stringify({ slices }). */
export function bodyBytes(slices: string[]): number {
  return encoder.encode(JSON.stringify({ slices })).length;
}

export interface Batch {
  /** Index of the first slice of this batch in the full slice list. */
  start: number;
  slices: string[];
}

/**
 * Split slices into contiguous batches whose request body stays within
 * `maxBytes`. A single slice larger than the limit travels alone.
 */
export function planBatches(slices: string[], maxBytes = MAX_BODY_BYTES): Batch[] {
  const batches: Batch[] = [];
  let cur: Batch | null = null;
  let size = BODY_FIXED_BYTES;
  for (let i = 0; i < slices.length; i++) {
    const s = slices[i]!;
    const add = encoder.encode(JSON.stringify(s)).length + 1; // value + comma
    if (cur && size + add > maxBytes) cur = null;
    if (!cur) {
      cur = { start: i, slices: [] };
      batches.push(cur);
      size = BODY_FIXED_BYTES;
    }
    cur.slices.push(s);
    size += add;
  }
  return batches;
}

/** Merge per-batch results (sliceIndex relative to each batch) into one extraction. */
export function mergeBatchResults(parts: Array<{ start: number; result: Extraction }>): Extraction {
  const ordered = [...parts].sort((a, b) => a.start - b.start);
  if (ordered.length === 1) return ordered[0]!.result;
  const raws = ordered.map(({ start, result }) => {
    const r = result as unknown as RawSliceResult;
    return {
      ...r,
      pricedLines: r.pricedLines.map((l) => ({ ...l, sliceIndex: (l.sliceIndex ?? 0) + start })),
      itinerary: r.itinerary.map((i) => ({ ...i, sliceIndex: (i.sliceIndex ?? 0) + start })),
      candidateGhosts: r.candidateGhosts.map((g) => ({ ...g, sliceIndex: (g.sliceIndex ?? 0) + start })),
    } satisfies RawSliceResult;
  });
  return mergeSliceResults(raws) as unknown as Extraction;
}

export type BatchOutcome =
  | { ok: true; result: Extraction }
  | { ok: false; reason: string; retryable: boolean };
export type ExtractOutcome = { ok: true; result: Extraction } | { ok: false; reason: string };
export type PostBatch = (slices: string[]) => Promise<BatchOutcome>;

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/**
 * Run every batch (at most `concurrency` at once), retrying a failed batch
 * once. If any batch still fails the whole upload fails, because a partial
 * read would silently drop ghosts.
 */
export async function extractInBatches(
  slices: string[],
  post: PostBatch,
  onProgress: (msg: string) => void,
  opts: { maxBytes?: number; concurrency?: number; retryDelayMs?: number } = {},
): Promise<ExtractOutcome> {
  const batches = planBatches(slices, opts.maxBytes);
  const total = batches.length;
  const results: Array<{ start: number; result: Extraction }> = [];
  let next = 0;
  let done = 0;
  let failure: string | null = null;

  const progress = (): void => {
    if (total > 1) onProgress(`Reading page ${Math.min(done + 1, total)} of ${total}…`);
  };

  const runOne = async (b: Batch): Promise<BatchOutcome> => {
    let out = await post(b.slices);
    if (!out.ok && out.retryable) {
      await sleep(opts.retryDelayMs ?? RETRY_DELAY_MS);
      out = await post(b.slices);
    }
    return out;
  };

  const worker = async (): Promise<void> => {
    while (failure === null) {
      const i = next++;
      const b = batches[i];
      if (!b) return;
      const out = await runOne(b);
      if (!out.ok) {
        failure ??= out.reason;
        return;
      }
      results.push({ start: b.start, result: out.result });
      done += 1;
      progress();
    }
  };

  progress();
  const n = Math.max(1, Math.min(opts.concurrency ?? BATCH_CONCURRENCY, total));
  await Promise.all(Array.from({ length: n }, worker));
  if (failure !== null) return { ok: false, reason: failure };
  if (results.length === 0) return { ok: false, reason: 'The reader could not read this file right now.' };
  return { ok: true, result: mergeBatchResults(results) };
}
