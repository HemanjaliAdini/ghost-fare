/**
 * gemini.ts – the one place that calls the Gemini API.
 *
 * Shared by api/extract.ts (web app) and packages/mcp (extract_quote).
 * The API key is passed in by the caller (read from GEMINI_API_KEY there).
 * It is sent in a request header, never in the URL, and never logged or
 * returned. Error messages are scrubbed of the key before they leave.
 */

import { SYSTEM_PROMPT, EXTRACTION_SCHEMA } from './prompt.js';
import { validateExtraction } from './schema.js';
import { mergeSliceResults } from './merge.js';
import type { ExtractionResult, RawSliceResult } from './types.js';

export const MODEL_PRIMARY = 'gemini-3.5-flash-lite';
export const MODEL_FALLBACK = 'gemini-flash-lite-latest';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';

export interface ImageSlice {
  /** Base64 image data, no data-URL prefix. */
  data: string;
  /** Defaults to image/png. */
  mimeType?: string;
}

/** Replace every occurrence of the key in a string. */
export function scrubKey(text: string, apiKey: string): string {
  return apiKey.length > 0 ? text.split(apiKey).join('[redacted]') : text;
}

interface GeminiPart {
  inlineData?: { mimeType: string; data: string };
  text?: string;
}

async function callGemini(
  model: string,
  apiKey: string,
  systemPrompt: string,
  slices: ImageSlice[],
  schema: unknown,
): Promise<string> {
  const parts: GeminiPart[] = [
    { text: systemPrompt },
    ...slices.map((s) => ({ inlineData: { mimeType: s.mimeType ?? 'image/png', data: s.data } })),
  ];
  const body = JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: { responseMimeType: 'application/json', responseSchema: schema },
  });

  const res = await fetch(`${GEMINI_BASE}/${model}:generateContent`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
    body,
    signal: AbortSignal.timeout(30_000),
  });

  if (!res.ok) {
    const errText = scrubKey(await res.text().catch(() => 'unknown error'), apiKey);
    throw Object.assign(new Error(`Gemini API error ${res.status}: ${errText}`), { status: res.status });
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
}

async function callGeminiWithRetry(
  apiKey: string,
  systemPrompt: string,
  slices: ImageSlice[],
  schema: unknown,
): Promise<string> {
  try {
    return await callGemini(MODEL_PRIMARY, apiKey, systemPrompt, slices, schema);
  } catch (err: unknown) {
    const status = (err as { status?: number }).status;
    const timedOut = err instanceof Error && (err.name === 'AbortError' || err.name === 'TimeoutError');
    if (status === 503 || timedOut) {
      await new Promise((resolve) => setTimeout(resolve, 1000));
      return await callGemini(MODEL_FALLBACK, apiKey, systemPrompt, slices, schema);
    }
    throw err;
  }
}

/**
 * extractFromSlices – run extraction on each tile, validate, stamp the tile
 * index and merge. Tiles whose output is invalid are skipped.
 * Returns null when no tile produced a valid result. Throws only on
 * network or API failure (message scrubbed of the key).
 */
export async function extractFromSlices(
  apiKey: string,
  slices: Array<string | ImageSlice>,
): Promise<ExtractionResult | null> {
  const tiles: ImageSlice[] = slices.map((s) => (typeof s === 'string' ? { data: s } : s));
  try {
    const results = await Promise.all(
      tiles.map(async (tile, idx): Promise<RawSliceResult | null> => {
        const raw = await callGeminiWithRetry(apiKey, SYSTEM_PROMPT, [tile], EXTRACTION_SCHEMA);
        try {
          const validated = validateExtraction(JSON.parse(raw) as unknown);
          return {
            ...validated,
            pricedLines: validated.pricedLines.map((l) => ({ ...l, sliceIndex: idx })),
            itinerary: validated.itinerary.map((i) => ({ ...i, sliceIndex: idx })),
            candidateGhosts: validated.candidateGhosts.map((g) => ({ ...g, sliceIndex: idx })),
          };
        } catch {
          return null;
        }
      }),
    );
    const valid = results.filter((r): r is RawSliceResult => r !== null);
    return valid.length === 0 ? null : mergeSliceResults(valid);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown error';
    throw new Error(scrubKey(msg, apiKey));
  }
}
