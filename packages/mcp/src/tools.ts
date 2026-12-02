/**
 * tools.ts – the four tool handlers as plain functions.
 *
 * Every handler returns { ok: true, data } or { ok: false, error } and never
 * throws. All money comes from @ghost-fare/engine; nothing here does maths.
 * The Gemini key is read only from the environment passed in, and is never
 * placed in any output.
 */
import { readFile, stat } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import {
  newSession,
  answerComponent,
  computeTotal,
  buildAskMessage,
  buildSeance,
  componentLabel,
  parseRupees,
  formatINR,
  openGhosts,
} from '@ghost-fare/engine';
import type { ComponentKey, Extraction, QuoteIn, Session } from '@ghost-fare/engine';
import { RawSliceResultSchema, extractFromSlices, scrubKey } from '@ghost-fare/extract';
import { z } from 'zod';
import { AnswerSchema } from './schemas.js';
import { bytesToSlices } from './pages.js';

export type Result<T> = { ok: true; data: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

export const MAX_JSON_BYTES = 5 * 1024 * 1024;
export const MAX_FILE_BYTES = 20 * 1024 * 1024;
const EXTRACT_EXT = new Set(['.pdf', '.png', '.jpg', '.jpeg', '.webp']);

export const NO_KEY_MESSAGE =
  'extract_quote needs the GEMINI_API_KEY environment variable, and it is not set. ' +
  'Set it in the environment that starts this server, or use assess_quote on a quote that is already structured ' +
  '(for example fixtures/quote-a.json).';

/** The key from the environment, or null when absent, blank or an unexpanded ${...} placeholder. */
export function readApiKey(env: NodeJS.ProcessEnv = process.env): string | null {
  const v = env['GEMINI_API_KEY']?.trim();
  if (!v || /^\$\{.*\}$/.test(v) || /^\$[A-Z_]+$/.test(v)) return null;
  return v;
}

// ── Loading quotes ────────────────────────────────────────────────────────────

type QuoteData = Extraction & QuoteIn;

function parseQuote(raw: unknown): Result<QuoteData> {
  const parsed = RawSliceResultSchema.safeParse(raw);
  if (!parsed.success) {
    const where = parsed.error.issues
      .slice(0, 3)
      .map((i) => (i.path.length > 0 ? i.path.join('.') : '(root)'))
      .join(', ');
    return fail(`The quote is not in the expected shape (problems at: ${where}). Use the shape of fixtures/quote-a.json.`);
  }
  return { ok: true, data: parsed.data as unknown as QuoteData };
}

async function loadQuote(
  quote: Record<string, unknown> | undefined,
  path: string | undefined,
  label: string,
): Promise<Result<QuoteData>> {
  if ((quote === undefined) === (path === undefined)) {
    return fail(`Give exactly one of ${label === 'quote' ? '"quote" or "path"' : `"quote${label}" or "path${label}"`}.`);
  }
  if (quote !== undefined) return parseQuote(quote);
  const file = resolve(path as string);
  if (extname(file).toLowerCase() !== '.json') return fail('The path must be a .json file.');
  try {
    const info = await stat(file);
    if (!info.isFile()) return fail('The path is not a file.');
    if (info.size > MAX_JSON_BYTES) return fail('The quote file is larger than 5 MB.');
    const text = await readFile(file, 'utf8');
    let raw: unknown;
    try {
      raw = JSON.parse(text) as unknown;
    } catch {
      return fail('The quote file is not valid JSON.');
    }
    return parseQuote(raw);
  } catch {
    return fail('The quote file could not be read.');
  }
}

// ── Answers ───────────────────────────────────────────────────────────────────

type AnswerIn = z.infer<typeof AnswerSchema>;

function applyAnswers(session: Session, answers: AnswerIn[] | undefined): Result<Session> {
  let s = session;
  for (const a of answers ?? []) {
    if (!s.components.some((c) => c.key === a.component)) {
      return fail(`The component "${a.component}" is not part of this quote, so it cannot be answered.`);
    }
    if (a.kind === 'included') {
      s = answerComponent(s, a.component, { kind: 'included' });
      continue;
    }
    if (a.rupees === undefined) return fail(`Answer for "${a.component}" needs "rupees" when kind is "amount".`);
    const paise = parseRupees(a.rupees);
    if (paise === null) return fail(`"${a.rupees}" is not a whole-rupee amount such as "98,500".`);
    s = answerComponent(s, a.component, { kind: 'amount', paise });
  }
  return { ok: true, data: s };
}

const money = (paise: number): { paise: number; formatted: string } => ({ paise, formatted: formatINR(paise) });

// ── assess_quote ──────────────────────────────────────────────────────────────

export async function assessQuote(input: {
  quote?: Record<string, unknown> | undefined;
  path?: string | undefined;
  answers?: AnswerIn[] | undefined;
}): Promise<Result<unknown>> {
  const q = await loadQuote(input.quote, input.path, 'quote');
  if (!q.ok) return q;
  const a = applyAnswers(newSession(q.data), input.answers);
  if (!a.ok) return a;
  const s = a.data;
  const total = computeTotal(s);

  return {
    ok: true,
    data: {
      headline: q.data.header.headline,
      pricedFor: s.occupancy.pricedFor,
      travellers: s.occupancy.actualCount,
      ghostCount: s.ghosts.length,
      openPriceAffecting: openGhosts(s).filter((g) => g.priceAffecting).length,
      ghosts: s.ghosts.map((g) => ({
        id: g.id,
        label: g.label,
        category: g.category,
        sourceText: g.sourceText,
        // Ghosts that ask the same question are merged; every wording stays in `sources`.
        places: g.sources.length,
        sources: g.sources.map((x) => x.text),
        reason: g.reason,
        question: g.question,
        status: g.status,
        priceAffecting: g.priceAffecting,
        component: g.componentKey,
      })),
      components: s.components.map((c) => ({
        key: c.key,
        label: c.label,
        state: c.state.kind,
        ...(c.state.kind === 'amount' ? money(c.state.paise) : {}),
      })),
      total:
        total.status === 'pending'
          ? {
              status: 'pending',
              missing: total.unknownKeys.map((k: ComponentKey) => ({ key: k, label: componentLabel(k) })),
              note: 'Pending: these components have no confirmed amount. Unknown is never counted as zero.',
            }
          : {
              status: 'complete',
              ...money(total.totalPaise),
              ...(total.tcs !== null
                ? {
                    tcs: {
                      ...money(total.tcs),
                      note: 'TCS is part of the total and is recoverable when you file your income tax return.',
                    },
                  }
                : {}),
            },
    },
  };
}

// ── diff_quotes ───────────────────────────────────────────────────────────────

export async function diffQuotes(input: {
  quoteA?: Record<string, unknown> | undefined;
  pathA?: string | undefined;
  quoteB?: Record<string, unknown> | undefined;
  pathB?: string | undefined;
}): Promise<Result<unknown>> {
  const a = await loadQuote(input.quoteA, input.pathA, 'A');
  if (!a.ok) return a;
  const b = await loadQuote(input.quoteB, input.pathB, 'B');
  if (!b.ok) return b;
  const s = buildSeance(a.data, b.data);
  const p = s.differencePaise;
  return {
    ok: true,
    data: {
      differencePaise: p,
      formatted: p === null ? null : formatINR(Math.abs(p)),
      direction: p === null ? 'unknown' : p > 0 ? 'b-cheaper' : p < 0 ? 'b-dearer' : 'same',
      basis:
        s.basis === 'per-person'
          ? 'Difference between the two headline prices as written, per person. It is not a solo price.'
          : 'Difference between the two headline prices as written. It is not a solo price, and a price is never halved or converted.',
      identical: s.identical,
      likeForLike: s.likeForLike,
      warnings: s.warnings,
      items: s.diff.items,
      summary: s.summary,
      questions: s.questions,
    },
  };
}

// ── draft_agency_message ──────────────────────────────────────────────────────

export async function draftAgencyMessage(input: {
  quote?: Record<string, unknown> | undefined;
  path?: string | undefined;
  answers?: AnswerIn[] | undefined;
}): Promise<Result<unknown>> {
  const q = await loadQuote(input.quote, input.path, 'quote');
  if (!q.ok) return q;
  const a = applyAnswers(newSession(q.data), input.answers);
  if (!a.ok) return a;
  const message = buildAskMessage(a.data);
  const count = openGhosts(a.data).filter((g) => g.priceAffecting).length;
  return {
    ok: true,
    data: {
      message,
      openQuestions: count,
      ...(message === null ? { note: 'Nothing left to ask. No open ghost affects the price.' } : {}),
    },
  };
}

// ── extract_quote ─────────────────────────────────────────────────────────────

export async function extractQuote(
  input: { path?: string | undefined; base64?: string | undefined },
  env: NodeJS.ProcessEnv = process.env,
): Promise<Result<unknown>> {
  if ((input.path === undefined) === (input.base64 === undefined)) {
    return fail('Give exactly one of "path" or "base64".');
  }
  const key = readApiKey(env);
  if (key === null) return fail(NO_KEY_MESSAGE);

  let bytes: Uint8Array;
  if (input.path !== undefined) {
    const file = resolve(input.path);
    if (!EXTRACT_EXT.has(extname(file).toLowerCase())) return fail('The path must be a .pdf, .png, .jpg, .jpeg or .webp file.');
    try {
      const info = await stat(file);
      if (!info.isFile()) return fail('The path is not a file.');
      if (info.size > MAX_FILE_BYTES) return fail('The file is larger than 20 MB.');
      bytes = await readFile(file);
    } catch {
      return fail('The file could not be read.');
    }
  } else {
    const b64 = input.base64 as string;
    if (b64.length > Math.ceil((MAX_FILE_BYTES * 4) / 3) + 8) return fail('The file is larger than 20 MB.');
    bytes = Buffer.from(b64, 'base64');
    if (bytes.length === 0) return fail('The base64 data is empty or invalid.');
  }

  try {
    const { slices, notice } = await bytesToSlices(bytes);
    if (slices.length === 0) return fail('No pages could be read from the file.');
    const result = await extractFromSlices(key, slices);
    if (result === null) return fail('The reader could not read this file. Try a clearer scan, or use assess_quote on a structured quote.');
    return { ok: true, data: { quote: result, ...(notice ? { notice } : {}) } };
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'unknown error';
    return fail(scrubKey(msg, key).slice(0, 300));
  }
}
