/**
 * api/extract.ts – Vercel serverless function for ghost extraction.
 *
 * POST /api/extract
 * Body: { slices: string[] }  (up to 12 base64-encoded JPEG/PNG slices).
 * The web app sends one upload as several requests (batches of JPEG
 * slices, each body under 3.5 MB); it merges the batch results itself.
 *
 * Security:
 * - GEMINI_API_KEY read from process.env ONLY; never logged or returned
 * - Request body guard: ≤4 MB (Content-Length and actual payload size)
 * - Per-IP rate limit: 20 requests / minute (one upload is several requests) (sliding window, in-process memory)
 * - Global daily cap: EXTRACT_DAILY_CAP requests per UTC day (default 200),
 *   in-process memory, so it is per warm instance and best-effort
 * - Missing key, cap reached or any failure: { fallback: true }
 * - Never logs the key or request bodies
 *
 * Gemini call, retry and merge: @ghost-fare/extract (extractFromSlices)
 *
 * On any failure after retries: returns { fallback: true }
 */

import type { VercelRequest, VercelResponse } from '@vercel/node';

// ── Types ─────────────────────────────────────────────────────────────────────

interface ExtractBody {
  slices: string[];
}

// ── Constants ─────────────────────────────────────────────────────────────────

const MAX_SLICES = 12;
const MAX_BODY_BYTES = 4 * 1024 * 1024; // 4 MB
const DEFAULT_DAILY_CAP = 200;
const CAP_MESSAGE =
  'The live demo has reached its daily limit. Showing the sample quote instead; try again tomorrow.';
const TOO_LARGE_MESSAGE =
  'A page in this file is larger than 4 MB after compression. Please upload a smaller file: a JPG of 1 to 2 MB, or a PDF with fewer pages.';
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const RATE_LIMIT_MAX = 20;

/** Image type from the first base64 characters, or null if not JPEG/PNG. */
function sniffMime(b64: string): 'image/jpeg' | 'image/png' | null {
  if (b64.startsWith('/9j/')) return 'image/jpeg';
  if (b64.startsWith('iVBORw0KGgo')) return 'image/png';
  return null;
}

// ── In-process rate limiter ───────────────────────────────────────────────────

const rateLimitMap = new Map<string, { timestamps: number[] }>();

function checkRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip) ?? { timestamps: [] };
  // Remove timestamps outside the window
  entry.timestamps = entry.timestamps.filter((t) => now - t < RATE_LIMIT_WINDOW_MS);
  if (entry.timestamps.length >= RATE_LIMIT_MAX) {
    rateLimitMap.set(ip, entry);
    return false; // rate limited
  }
  entry.timestamps.push(now);
  rateLimitMap.set(ip, entry);
  return true;
}

// ── Global daily cap ─────────────────────────────────────────────────────────

let capDay = '';
let capCount = 0;

function dailyCap(): number {
  const n = Number.parseInt(process.env['EXTRACT_DAILY_CAP'] ?? '', 10);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_DAILY_CAP;
}

/** Counts one request against today's (UTC) budget. Returns false when exhausted. */
function takeDailyBudget(): boolean {
  const day = new Date().toISOString().slice(0, 10);
  if (day !== capDay) {
    capDay = day;
    capCount = 0;
  }
  if (capCount >= dailyCap()) return false;
  capCount += 1;
  return true;
}

// ── Lazy import of extract package ───────────────────────────────────────────

async function getExtractModules() {
  return await import('@ghost-fare/extract');
}

// ── Handler ───────────────────────────────────────────────────────────────────

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  // Size guard: check content-length header first
  const contentLength = parseInt(req.headers['content-length'] ?? '0', 10);
  if (contentLength > MAX_BODY_BYTES) {
    res.status(413).json({ error: 'Request body too large (max 4 MB)', message: TOO_LARGE_MESSAGE });
    return;
  }

  // Rate limiting
  const forwarded = req.headers['x-forwarded-for'];
  const ip =
    (Array.isArray(forwarded) ? forwarded[0] : forwarded)?.split(',')[0]?.trim() ||
    req.socket?.remoteAddress ||
    'unknown';

  if (!checkRateLimit(ip)) {
    res.status(429).json({ error: 'Rate limit exceeded. Please wait a minute.' });
    return;
  }

  // Parse body (Vercel parses JSON automatically when Content-Type is application/json)
  const body = req.body as Partial<ExtractBody>;
  if (!body?.slices || !Array.isArray(body.slices)) {
    res.status(400).json({ error: 'Missing slices array in request body' });
    return;
  }

  if (body.slices.length > MAX_SLICES) {
    res.status(400).json({ error: `Too many slices (max ${MAX_SLICES})` });
    return;
  }

  // Content-Length can be absent or wrong, so also measure the payload itself
  if (body.slices.some((x) => typeof x !== 'string')) {
    res.status(400).json({ error: 'slices must be strings' });
    return;
  }
  const mimes = body.slices.map(sniffMime);
  if (mimes.some((m) => m === null)) {
    res.status(400).json({ error: 'slices must be base64 JPEG or PNG images' });
    return;
  }
  const payloadBytes = body.slices.reduce((n, x) => n + x.length, 0);
  if (payloadBytes > MAX_BODY_BYTES) {
    res.status(413).json({ error: 'Request body too large (max 4 MB)', message: TOO_LARGE_MESSAGE });
    return;
  }

  // Read API key from environment only – never log it
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    // No key: return fallback signal (demo mode will use cached fixtures)
    res.status(200).json({ fallback: true });
    return;
  }

  // Global daily cap: only requests that would call Gemini use budget
  if (!takeDailyBudget()) {
    res.status(200).json({ fallback: true, message: CAP_MESSAGE });
    return;
  }

  try {
    const { extractFromSlices } = await getExtractModules();
    const merged = await extractFromSlices(
      apiKey,
      body.slices.map((data, i) => ({ data, mimeType: mimes[i] ?? 'image/png' })),
    );
    if (merged === null) {
      res.status(200).json({ fallback: true });
      return;
    }
    res.status(200).json(merged);
  } catch {
    // Any failure after retries → fallback signal
    res.status(200).json({ fallback: true });
  }
}
