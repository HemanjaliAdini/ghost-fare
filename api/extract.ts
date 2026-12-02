/**
 * api/extract.ts – Vercel serverless function for ghost extraction.
 *
 * POST /api/extract
 * Body: { slices: string[] }  (up to 12 base64-encoded JPEG/PNG slices)
 *
 * Security:
 * - GEMINI_API_KEY read from process.env ONLY; never logged or returned
 * - Request body guard: ≤4.5 MB
 * - Per-IP rate limit: 10 requests / minute (sliding window, in-process memory)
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
const MAX_BODY_BYTES = 4.5 * 1024 * 1024; // 4.5 MB
const RATE_LIMIT_WINDOW_MS = 60_000; // 1 minute
const RATE_LIMIT_MAX = 10;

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
    res.status(413).json({ error: 'Request body too large (max 4.5 MB)' });
    return;
  }

  // Rate limiting
  const ip =
    (Array.isArray(req.headers['x-forwarded-for'])
      ? req.headers['x-forwarded-for'][0]
      : req.headers['x-forwarded-for']) ??
    req.socket?.remoteAddress ??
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

  // Read API key from environment only – never log it
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    // No key: return fallback signal (demo mode will use cached fixtures)
    res.status(200).json({ fallback: true });
    return;
  }

  try {
    const { extractFromSlices } = await getExtractModules();
    const merged = await extractFromSlices(apiKey, body.slices);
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
