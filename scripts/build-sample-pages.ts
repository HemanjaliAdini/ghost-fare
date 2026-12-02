/**
 * scripts/build-sample-pages.ts
 *
 * Reads PDF-slice PNGs from the research folder, finds agency branding with
 * tesseract.js word boxes, covers it with neutral blocks labelled "Agency",
 * and writes anonymised PNGs to apps/web/public/samples/quote-a|quote-b|quote-c.
 *
 * Detected (all anchored on OCR word boxes, nothing agency-specific hard-coded):
 *  - "Curated by" staff card: photo, name, WhatsApp/Call buttons
 *  - brand name: learned from the line under "Curated by", then covered on every page
 *  - logo: banner area above the greeting on the first page
 *  - phone numbers, e-mail addresses, URLs
 *  - Google rating block
 *
 * Usage: node scripts/build-sample-pages.ts   (Node 22.6+ strips types)
 * No API calls; purely local OCR + canvas.
 */

import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createWorker } from 'tesseract.js';
import { createCanvas, loadImage } from '@napi-rs/canvas';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SLICES_DIR = '/Users/hemanjaliadini/Documents/Ghost-Fare-Research/pdf-slices';

interface BBox { x0: number; y0: number; x1: number; y1: number }
interface Word { text: string; confidence: number; bbox: BBox }
interface Box extends BBox { label: string }

const JOBS = [
  { prefix: 'Japan-6N', out: join(ROOT, 'apps/web/public/samples/quote-a'), count: 7 },
  { prefix: 'Japan-6N-1', out: join(ROOT, 'apps/web/public/samples/quote-b'), count: 7 },
  { prefix: 'Japan-8N', out: join(ROOT, 'apps/web/public/samples/quote-c'), count: 8 },
];

const PHONE = /(\+?\d[\d\s-]{8,}\d)/;
const EMAIL = /\S+@\S+\.\S+/;
const URL_RE = /(https?:\/\/|www\.|\.com\b|\.in\b)/i;
/** Words that are generic and must not be treated as the brand name. */
const GENERIC = new Set(['tours', 'tour', 'travel', 'travels', 'holidays', 'trips', 'trip', 'by', 'curated', 'and']);

const clean = (s: string): string => s.replace(/[^\p{L}\p{N}]/gu, '');
const find = (ws: Word[], re: RegExp): Word | undefined => ws.find((w) => w.confidence > 40 && re.test(w.text));

/** Levenshtein distance. */
function editDistance(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

/**
 * True if a word is a brand token, contains it exactly (e.g. "BrandTours"), or is an OCR variant:
 * whole word within edit distance 2 (1 for tokens under 6 letters), or an equal-length window within 1.
 */
function matchesBrand(text: string, brand: string[], fuzzy = true): boolean {
  const c = clean(text).toLowerCase();
  if (!c) return false;
  for (const b of brand.map((x) => x.toLowerCase())) {
    if (b.length < 4) continue;
    if (c.includes(b)) return true;
    if (!fuzzy) continue;
    const tol = b.length >= 6 ? 2 : 1;
    if (Math.abs(c.length - b.length) <= tol && editDistance(c, b) <= tol) return true;
    for (let i = 0; i + b.length <= c.length; i++) if (editDistance(c.slice(i, i + b.length), b) <= 1) return true;
  }
  return false;
}

/** Brand tokens: capitalised words on the line(s) just below "Curated". */
function learnBrand(ws: Word[]): string[] {
  const cur = find(ws, /^curated$/i);
  if (!cur) return [];
  return ws
    .filter((w) => w.bbox.y0 > cur.bbox.y1 - 5 && w.bbox.y0 < cur.bbox.y1 + 70 && w.confidence > 50)
    .map((w) => clean(w.text))
    .filter((t) => t.length >= 4 && /^[A-Z]/.test(t) && !GENERIC.has(t.toLowerCase()) && !/\d/.test(t));
}

function detect(ws: Word[], w: number, h: number, pageIndex: number, brand: string[]): Box[] {
  const boxes: Box[] = [];
  const add = (x0: number, y0: number, x1: number, y1: number): void => {
    boxes.push({ x0: Math.max(0, x0), y0: Math.max(0, y0), x1: Math.min(w, x1), y1: Math.min(h, y1), label: 'Agency' });
  };

  // Staff card: photo above "Curated", name + buttons below.
  const cur = find(ws, /^curated$/i);
  if (cur) add(0.2 * w, cur.bbox.y0 - 110, 0.8 * w, cur.bbox.y1 + 165);

  // Google rating block.
  const goog = find(ws, /^google$/i);
  if (goog) add(0.22 * w, goog.bbox.y0 - 35, 0.8 * w, goog.bbox.y0 + 100);

  // Logo banner on the first page: above the greeting.
  if (pageIndex === 0) {
    const hi = ws.find((x) => /^hi,?$/i.test(x.text) && x.bbox.y0 < 0.15 * h);
    add(0.25 * w, 0, 0.75 * w, hi ? hi.bbox.y0 - 12 : 150);
  }

  for (const word of ws) {
    const t = word.text;
    // Brand words are covered at any OCR confidence, so a word is never dropped from words.json uncovered.
    if (matchesBrand(t, brand)) {
      // Include a following "Tours"/"Travels" word on the same line.
      const next = ws.find((n) => n !== word && Math.abs(n.bbox.y0 - word.bbox.y0) < 12 && n.bbox.x0 >= word.bbox.x1 - 2 && n.bbox.x0 - word.bbox.x1 < 30 && GENERIC.has(clean(n.text).toLowerCase()));
      add(word.bbox.x0 - 8, word.bbox.y0 - 6, (next ?? word).bbox.x1 + 8, word.bbox.y1 + 6);
    } else if (word.confidence >= 30 && (PHONE.test(t) || EMAIL.test(t) || URL_RE.test(t))) {
      add(word.bbox.x0 - 10, word.bbox.y0 - 8, word.bbox.x1 + 10, word.bbox.y1 + 8);
    }
  }
  return boxes;
}

const overlaps = (a: BBox, b: BBox): boolean => a.x0 < b.x1 && a.x1 > b.x0 && a.y0 < b.y1 && a.y1 > b.y0;

const LEAK_URL = /(https?|www|\.com|\.in\b|\.net|\.org|\.co\b)/i;
/**
 * Build-time guard. Throws if a word that is about to be published could identify the agency
 * or a person. Brand tokens are held in memory only and are never printed or written.
 */
function guardWords(words: { t: string }[], brand: string[], where: string): void {
  for (const w of words) {
    let why: string | null = null;
    if (matchesBrand(w.t, brand)) why = 'brand token';
    else if (LEAK_URL.test(w.t)) why = 'URL or domain';
    else if (EMAIL.test(w.t) || w.t.includes('@')) why = 'email or @';
    else if (/\d{10,}/.test(w.t.replace(/[\s,.\-+()]/g, ''))) why = '10+ digit run';
    // Never echo the offending text: it may be the thing we are hiding.
    if (why) throw new Error(`Redaction guard: ${where}: a remaining word matches (${why}). Fix detect() and rebuild.`);
  }
}

/**
 * Re-OCR a redacted PNG and throw if any brand token (fuzzy), URL, email or 10+ digit number is still readable.
 * Nothing that was read is printed.
 */
async function verifyImage(worker: Awaited<ReturnType<typeof createWorker>>, png: Buffer, brand: string[], where: string): Promise<void> {
  const res = await worker.recognize(png, {}, { blocks: true });
  const problems = new Set<string>();
  for (const b of res.data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) {
    const words = l.words.map((w) => w.text);
    const joined = words.join(' ');
    const bb = l.bbox;
    const digits = joined.replace(/[\s,.\-+()]/g, '');
    if (words.some((w) => matchesBrand(w, brand)) || matchesBrand(joined, brand, false)) { problems.add('brand token'); if (process.env.DEBUG_REDACT) console.error(`   brand @ ${bb.x0},${bb.y0},${bb.x1},${bb.y1} conf ${l.words.map((w) => Math.round(w.confidence)).join('/')}`); }
    if (LEAK_URL.test(joined) || URL_RE.test(joined)) problems.add('URL or domain');
    if (EMAIL.test(joined)) { problems.add('email or @'); if (process.env.DEBUG_REDACT) console.error(`   email @ ${bb.x0},${bb.y0},${bb.x1},${bb.y1}`); }
    if (/\d{10,}/.test(digits)) problems.add('10+ digit run');
  }
  if (problems.size) throw new Error(`Image verification failed: ${where}: still readable after redaction (${[...problems].join(', ')}).`);
}

async function main(): Promise<void> {
  const worker = await createWorker('eng');
  const written: string[] = [];
  const added: string[] = [];
  try {
    const loaded = new Map<string, { i: number; img: Awaited<ReturnType<typeof loadImage>>; ws: Word[] }[]>();
    for (const job of JOBS) {
      const pages: { i: number; img: Awaited<ReturnType<typeof loadImage>>; ws: Word[] }[] = [];
      for (let i = 0; i < job.count; i++) {
        const src = join(SLICES_DIR, `${job.prefix}_${i}.png`);
        if (!existsSync(src)) { console.warn(`missing: ${src}`); continue; }
        const img = await loadImage(readFileSync(src));
        const res = await worker.recognize(src, {}, { blocks: true });
        const ws: Word[] = [];
        for (const b of res.data.blocks ?? []) for (const p of b.paragraphs) for (const l of p.lines) for (const wd of l.words) ws.push({ text: wd.text, confidence: wd.confidence, bbox: wd.bbox });
        pages.push({ i, img, ws });
      }
      loaded.set(job.prefix, pages);
    }
    // Brand tokens are learned from every page of both quotes and kept in memory only.
    const brand = [...new Set([...loaded.values()].flatMap((ps) => ps.flatMap((p) => learnBrand(p.ws))))];
    console.log(`learned ${brand.length} brand token(s)`);

    for (const job of JOBS) {
      mkdirSync(job.out, { recursive: true });
      const pages = loaded.get(job.prefix) ?? [];
      const wordsPath = join(job.out, 'words.json');
      const prevCounts = new Map<number, number>();
      if (existsSync(wordsPath)) {
        for (const p of JSON.parse(readFileSync(wordsPath, 'utf8')) as { page: number; redacted: unknown[] }[]) prevCounts.set(p.page, p.redacted.length);
      }

      const boxesByPage = new Map<number, Box[]>();
      for (const { i, img, ws } of pages) {
        const canvas = createCanvas(img.width, img.height);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        const boxes = detect(ws, img.width, img.height, i, brand).filter((b) => b.x1 > b.x0 && b.y1 > b.y0);
        boxesByPage.set(i, boxes);
        for (const b of boxes) {
          const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
          if (bw <= 0 || bh <= 0) continue;
          ctx.fillStyle = '#4a4e56';
          ctx.fillRect(b.x0, b.y0, bw, bh);
          ctx.fillStyle = '#ffffff';
          ctx.font = `bold ${Math.max(10, Math.min(28, Math.floor(bh * 0.5)))}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(b.label, b.x0 + bw / 2, b.y0 + bh / 2);
        }
        const out = join(job.out, `page-${i}.png`);
        const png = canvas.toBuffer('image/png');
        writeFileSync(out, png);
        written.push(out);
        await verifyImage(worker, png, brand, `${job.prefix} page ${i}`);
        const before = prevCounts.get(i);
        if (before !== undefined && boxes.length > before) added.push(`${job.prefix} page ${i}: ${boxes.length - before} new block(s)`);
        console.log(`  ${boxes.length} cover(s), verified -> ${out}`);
      }
      // Word boxes for the UI (ghost placement). Any word touching a redaction block is dropped,
      // and the redaction boxes are stored so a test can verify nothing overlaps them.
      const wordsOut = pages.map((p) => {
        const red = boxesByPage.get(p.i) ?? [];
        // Symbol-only words are OCR misreads of icons ("@", "©"); they carry no text to place a ghost on.
        const kept = p.ws.filter((w) => w.confidence > 30 && /[\p{L}\p{N}]/u.test(w.text) && !red.some((r) => overlaps(w.bbox, r)));
        const words = kept.map((w) => ({ t: w.text, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 }));
        guardWords(words, brand, `${job.prefix} page ${p.i}`);
        return {
          page: p.i,
          width: p.img.width,
          height: p.img.height,
          redacted: red.map((r) => ({ x0: Math.round(r.x0), y0: Math.round(r.y0), x1: Math.round(r.x1), y1: Math.round(r.y1) })),
          words,
        };
      });
      writeFileSync(wordsPath, JSON.stringify(wordsOut));
      console.log(`  word boxes -> ${wordsPath}`);
    }
  } finally {
    await worker.terminate();
  }
  console.log(added.length ? `\nNew redaction blocks:\n  ${added.join('\n  ')}` : '\nNo new redaction blocks.');
  console.log('\nOutput folders to check visually:');
  for (const j of JOBS) console.log('  ' + j.out);
}

main().catch((e: unknown) => { console.error('Fatal:', (e as Error).message); process.exit(1); });
