/**
 * scripts/build-fixtures.ts
 *
 * Reads page-slice PNGs from /Users/hemanjaliadini/Documents/Ghost-Fare-Research/pdf-slices/,
 * calls the Gemini API for structured extraction, anonymises the result,
 * and writes fixtures/quote-a.json (Japan 6N), quote-b.json (Japan 6N-1) and quote-c.json (Japan 8N).
 *
 * Requires GEMINI_API_KEY in .env.local (never prints it).
 *
 * Usage: npx tsx scripts/build-fixtures.ts [quote-a] [quote-b] [quote-c]
 *   With no arguments every fixture is rebuilt. Name fixtures to rebuild only those.
 */

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');

// Load API key from .env.local
loadDotenv({ path: join(ROOT, '.env.local') });

const SLICES_DIR = '/Users/hemanjaliadini/Documents/Ghost-Fare-Research/pdf-slices';
const FIXTURES_DIR = join(ROOT, 'fixtures');

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const MODEL_PRIMARY = 'gemini-3.5-flash-lite';
const MODEL_FALLBACK = 'gemini-3.1-flash-lite';

// ── Anonymisation patterns ────────────────────────────────────────────────────

interface AnonRule {
  pattern: RegExp;
  replacement: string;
}

const ANON_RULES: AnonRule[] = [
  // Indian phone numbers
  { pattern: /\+91[\s-]?\d{5}[\s-]?\d{5}/g, replacement: '+91 00000 00000' },
  { pattern: /\b0\d{9,10}\b/g, replacement: '0000000000' },
  { pattern: /\b\d{10}\b/g, replacement: '0000000000' },
  // Google review / rating text
  { pattern: /\d+(\.\d)?\s*(stars?|rating)/gi, replacement: 'X.X stars' },
  { pattern: /\d+\s+Google reviews?/gi, replacement: 'Google reviews' },
  { pattern: /Google\s+Rating:\s*[\d.]+/gi, replacement: 'Google Rating: X.X' },
  // URLs
  { pattern: /https?:\/\/[^\s"']+/g, replacement: 'https://example.com' },
  { pattern: /www\.[^\s"']+/g, replacement: 'example.com' },
  // Email addresses
  { pattern: /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, replacement: 'info@example.com' },
];

// Agency-specific text to replace (generic patterns, not hard-coded names)
// These are applied to the JSON string representation
const TEXT_REPLACEMENTS: Array<[RegExp, string]> = [
  // Agency brand names: Title Case words ending in Tours/Travels/Holidays/Tourism/Vacations
  // Does NOT match bare "Tour" (e.g. "Tokyo City Tour") — requires plural or compound suffix.
  [/\b[A-Z][a-z]+(?: [A-Z][a-z]+)* (?:Tours|Travels|Holidays|Tourism|Vacations|Travel)\b/g, 'A Chennai travel agency'],
  // Staff names preceded by common titles
  [/\b(?:Mr|Ms|Mrs|Dr)\.?\s+[A-Z][a-z]+(?: [A-Z][a-z]+)?\b/g, 'Travel Advisor'],
];

function anonymise(text: string): string {
  let result = text;
  for (const { pattern, replacement } of ANON_RULES) {
    result = result.replace(pattern, replacement);
  }
  for (const [pattern, replacement] of TEXT_REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  return result;
}

function anonymiseResult(obj: unknown): unknown {
  const json = JSON.stringify(obj);
  const cleaned = anonymise(json);
  return JSON.parse(cleaned) as unknown;
}

// ── Gemini API call ───────────────────────────────────────────────────────────

async function callGemini(
  model: string,
  apiKey: string,
  systemPrompt: string,
  sliceBase64: string[],
  schema: unknown,
): Promise<string> {
  const parts = [
    { text: systemPrompt },
    ...sliceBase64.map((data) => ({
      inlineData: { mimeType: 'image/png', data },
    })),
  ];

  const body = JSON.stringify({
    contents: [{ role: 'user', parts }],
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: schema,
    },
  });

  const url = `${GEMINI_BASE}/${model}:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body,
    signal: AbortSignal.timeout(90_000),
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => 'unknown');
    throw new Error(`Gemini ${res.status}: ${errText.slice(0, 200)}`);
  }

  const json = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  return json.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
}

async function callWithFallback(
  apiKey: string,
  systemPrompt: string,
  sliceBase64: string[],
  schema: unknown,
): Promise<string> {
  try {
    return await callGemini(MODEL_PRIMARY, apiKey, systemPrompt, sliceBase64, schema);
  } catch (err) {
    console.warn(`Primary model failed, trying fallback: ${(err as Error).message}`);
    await new Promise((r) => setTimeout(r, 2000));
    return await callGemini(MODEL_FALLBACK, apiKey, systemPrompt, sliceBase64, schema);
  }
}

// ── Load PNG slices as base64 ─────────────────────────────────────────────────

function loadSlices(prefix: string, count: number): string[] {
  const slices: string[] = [];
  for (let i = 0; i < count; i++) {
    const path = join(SLICES_DIR, `${prefix}_${i}.png`);
    if (!existsSync(path)) {
      console.warn(`Slice not found: ${path}`);
      continue;
    }
    slices.push(readFileSync(path).toString('base64'));
  }
  return slices;
}

// ── Main ──────────────────────────────────────────────────────────────────────

async function buildFixture(
  slicePrefix: string,
  sliceCount: number,
  outputFile: string,
  apiKey: string,
): Promise<void> {
  console.log(`\nBuilding fixture for ${slicePrefix}...`);

  // Dynamic import to get the extract package modules
  const { SYSTEM_PROMPT, EXTRACTION_SCHEMA, validateExtraction, mergeSliceResults, runAuditPass } =
    await import('@ghost-fare/extract');

  const slices = loadSlices(slicePrefix, sliceCount);
  if (slices.length === 0) {
    throw new Error(`No slices found for ${slicePrefix}`);
  }
  console.log(`  Loaded ${slices.length} slice(s)`);

  // Extract each slice individually (in batches of 2 to stay under token limits)
  const rawResults = [];
  const BATCH_SIZE = 2;
  for (let i = 0; i < slices.length; i += BATCH_SIZE) {
    const batch = slices.slice(i, i + BATCH_SIZE);
    const batchIdx = Math.floor(i / BATCH_SIZE);
    console.log(`  Calling Gemini for slices ${i}–${Math.min(i + BATCH_SIZE, slices.length) - 1}...`);
    try {
      const raw = await callWithFallback(apiKey, SYSTEM_PROMPT, batch, EXTRACTION_SCHEMA);
      const parsed = JSON.parse(raw) as unknown;
      const validated = validateExtraction(parsed);
      // Re-stamp sliceIndex to actual indices
      rawResults.push({
        ...validated,
        pricedLines: validated.pricedLines.map((l) => ({ ...l, sliceIndex: i })),
        itinerary: validated.itinerary.map((itm) => ({ ...itm, sliceIndex: i })),
        dayTitles: validated.dayTitles?.map((t) => ({ ...t, sliceIndex: i })) ?? [],
        candidateGhosts: validated.candidateGhosts.map((g) => ({ ...g, sliceIndex: i })),
      });
    } catch (err) {
      console.warn(`  Slice batch ${batchIdx} failed: ${(err as Error).message}`);
    }
    // Polite pause between calls
    if (i + BATCH_SIZE < slices.length) {
      await new Promise((r) => setTimeout(r, 1500));
    }
  }

  if (rawResults.length === 0) {
    throw new Error(`All slice extractions failed for ${slicePrefix}`);
  }

  // Merge across slices
  const merged = mergeSliceResults(rawResults as Parameters<typeof mergeSliceResults>[0]);

  // Second audit pass: concatenate all itinerary text + terms + marketing claims + check times
  const fullText = [
    merged.header.travellers,
    merged.header.inclusions.join(', '),
    ...(merged.marketingClaims.length > 0
      ? ['Marketing claims: ' + merged.marketingClaims.join('; ')]
      : []),
    merged.itinerary.map((i) => `Day ${i.day}: ${i.text}`).join('\n'),
    'Exclusions: ' + merged.terms.exclusions.join('; '),
    'Cancellation: ' + merged.terms.cancellation.join('; '),
    'Surcharges: ' + merged.terms.surcharges.join('; '),
    ...(merged.terms.standardCheckInTime
      ? ['Standard check-in: ' + merged.terms.standardCheckInTime]
      : []),
    ...(merged.terms.standardCheckOutTime
      ? ['Standard check-out: ' + merged.terms.standardCheckOutTime]
      : []),
  ].join('\n');

  console.log('  Running audit pass...');
  try {
    const { AUDIT_SYSTEM_PROMPT, AUDIT_SCHEMA } = await import('@ghost-fare/extract');
    const auditedGhosts = await runAuditPass(
      async (prompt, text, schema) => {
        return await callWithFallback(apiKey, prompt + '\n\nQUOTE TEXT:\n' + text, [], schema);
      },
      fullText,
      merged.candidateGhosts,
    );
    merged.candidateGhosts = auditedGhosts;
  } catch (err) {
    console.warn(`  Audit pass failed (non-fatal): ${(err as Error).message}`);
  }

  // Anonymise before writing
  const anonymised = anonymiseResult(merged);

  writeFileSync(outputFile, JSON.stringify(anonymised, null, 2), 'utf-8');
  console.log(`  Written: ${outputFile}`);
  console.log(`  Ghosts found: ${merged.candidateGhosts.length}`);
  console.log(`  Itinerary items: ${merged.itinerary.length}`);
  console.log(`  Priced lines: ${merged.pricedLines.length}`);
}

async function main() {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey) {
    console.error('ERROR: GEMINI_API_KEY not set in .env.local');
    process.exit(1);
  }
  // Never print the key

  console.log('Building Ghost Fare fixtures...');
  console.log('Slices dir:', SLICES_DIR);
  console.log('Fixtures dir:', FIXTURES_DIR);

  const JOBS = [
    { name: 'quote-a', prefix: 'Japan-6N', count: 7 },
    { name: 'quote-b', prefix: 'Japan-6N-1', count: 7 },
    { name: 'quote-c', prefix: 'Japan-8N', count: 8 },
  ];
  const wanted = process.argv.slice(2);
  const unknown = wanted.filter((w) => !JOBS.some((j) => j.name === w));
  if (unknown.length) throw new Error(`Unknown fixture name(s): ${unknown.join(', ')}`);
  for (const job of JOBS) {
    if (wanted.length && !wanted.includes(job.name)) continue;
    await buildFixture(job.prefix, job.count, join(FIXTURES_DIR, `${job.name}.json`), apiKey);
  }

  console.log('\nDone. Fixtures written to fixtures/.');
}

main().catch((err) => {
  console.error('Fatal error:', (err as Error).message);
  process.exit(1);
});
