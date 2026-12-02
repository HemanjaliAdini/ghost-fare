/**
 * match.ts – fuzzy-match a ghost's quote wording to OCR word boxes so the
 * marker can sit on the exact words. Pure, no DOM.
 */

export interface WordBox {
  t: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface PageWords {
  page: number;
  width: number;
  height: number;
  words: WordBox[];
}

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface Placement {
  page: number;
  /** One rectangle per text line, in page pixels. */
  rects: Rect[];
  score: number;
}

const MAX_TOKENS = 14;
const MIN_SCORE = 0.7;

export function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0);
}

function editWithin1(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Tokens match exactly, or within one OCR slip when long enough. */
export function tokenMatch(a: string, b: string): boolean {
  if (a === b) return true;
  return a.length > 4 && b.length > 4 && editWithin1(a, b);
}

interface Flat {
  tok: string;
  box: WordBox;
}

function flatten(p: PageWords): Flat[] {
  const out: Flat[] = [];
  for (const box of p.words) for (const tok of tokens(box.t)) out.push({ tok, box });
  return out;
}

function groupLines(boxes: WordBox[]): Rect[] {
  const rects: Rect[] = [];
  for (const b of boxes) {
    const cy = (b.y0 + b.y1) / 2;
    const last = rects[rects.length - 1];
    if (last && cy > last.y0 && cy < last.y1 && b.x0 >= last.x0 - 4) {
      last.x0 = Math.min(last.x0, b.x0);
      last.y0 = Math.min(last.y0, b.y0);
      last.x1 = Math.max(last.x1, b.x1);
      last.y1 = Math.max(last.y1, b.y1);
    } else {
      rects.push({ x0: b.x0, y0: b.y0, x1: b.x1, y1: b.y1 });
    }
  }
  return rects;
}

/**
 * Find the best place for `text`. Words must appear in order; a few extra
 * OCR words in between are tolerated. Returns null when nothing scores ≥ 0.7.
 */
export function findPlacement(text: string, pages: PageWords[], preferPage: number | null = null): Placement | null {
  let want = tokens(text).slice(0, MAX_TOKENS);
  // OCR often drops a lone leading digit ("1 Double Bed" -> "Double Bed"). With 3+ tokens, ignore 1-character ones.
  if (want.length >= 3) want = want.filter((t) => t.length > 1);
  if (want.length === 0) return null;
  const minScore = want.length === 1 ? 1 : MIN_SCORE;
  let best: (Placement & { rank: number }) | null = null;

  for (const p of pages) {
    const flat = flatten(p);
    for (let i = 0; i < flat.length; i++) {
      if (!tokenMatch(flat[i]!.tok, want[0]!)) continue;
      let j = 1;
      let end = i;
      const limit = Math.min(flat.length, i + want.length + 6);
      for (let k = i + 1; k < limit && j < want.length; k++) {
        if (tokenMatch(flat[k]!.tok, want[j]!)) {
          j++;
          end = k;
        }
      }
      const score = j / want.length;
      if (score < minScore) continue;
      const span = end - i + 1;
      const rank = score - span * 0.001 + (preferPage !== null && p.page === preferPage ? 0.02 : 0);
      if (!best || rank > best.rank) {
        const boxes = flat.slice(i, end + 1).map((f) => f.box);
        // de-duplicate boxes that hold several tokens
        const uniq = boxes.filter((b, idx) => boxes.indexOf(b) === idx);
        best = { page: p.page, rects: groupLines(uniq), score, rank };
      }
    }
  }
  return best ? { page: best.page, rects: best.rects, score: best.score } : null;
}

/** Where each source of a (possibly merged) ghost sits on the pages. One entry per source, null when not found. */
export function placeSources(
  sources: readonly { text: string; pageHint: number | null }[],
  words: PageWords[],
): Array<Placement | null> {
  return sources.map((s) => findPlacement(s.text, words, s.pageHint));
}

/** The placement used to scroll to a ghost and to order the summoning: the first source that was found. */
export const firstPlacement = (ps: readonly (Placement | null)[]): Placement | null => ps.find((p) => p !== null) ?? null;

/**
 * Which ghosts get a "wording not found" pin, and on which page.
 * A ghost with a placement anywhere is never pinned. Others go to their hinted
 * page (clamped to the pages that exist), or the first page.
 */
export function unplacedByPage(
  ghosts: { id: string; pageHint: number | null }[],
  placements: ReadonlyMap<string, Placement | null>,
  pageCount: number,
): Map<number, string[]> {
  const out = new Map<number, string[]>();
  if (pageCount <= 0) return out;
  for (const g of ghosts) {
    if (placements.get(g.id)) continue;
    const page = Math.min(Math.max(g.pageHint ?? 0, 0), pageCount - 1);
    const list = out.get(page) ?? [];
    list.push(g.id);
    out.set(page, list);
  }
  return out;
}

export type GlyphSide = 'above' | 'right' | 'left';

/**
 * Room the floating glyph needs, in page pixels. Above: the 20px gap, the
 * glyph and its bob, with margin for pages drawn smaller than 825px on
 * phones. Beside: a short gap plus the glyph, centred on the matched line.
 */
export const GLYPH_ROOM_ABOVE = 80;
export const GLYPH_ROOM_SIDE = 48;
export const GLYPH_SIZE = 24;

const overlaps = (a: Rect, b: Rect): boolean => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;

/**
 * Where the ghost glyph floats relative to its matched box, so it never
 * covers other wording. Above if that space is clear of words; otherwise
 * beside the box, in the right (or left) margin of the matched line. If no
 * side is fully clear, the side with the fewest words in the way wins
 * (ties prefer right, then left, then above).
 */
export function glyphSide(rect: Rect, words: readonly WordBox[], pageWidth: number): GlyphSide {
  const others = words.filter((w) => !overlaps(w, rect));
  const midY = (rect.y0 + rect.y1) / 2;
  const half = Math.max(rect.y1 - rect.y0, GLYPH_SIZE) / 2;
  const up = GLYPH_ROOM_ABOVE;
  const side = GLYPH_ROOM_SIDE;
  const zones: Record<GlyphSide, Rect | null> = {
    above: rect.y0 - up >= 0 ? { x0: rect.x0, y0: rect.y0 - up, x1: Math.min(rect.x1, rect.x0 + up), y1: rect.y0 } : null,
    right: rect.x1 + side <= pageWidth ? { x0: rect.x1, y0: midY - half, x1: rect.x1 + side, y1: midY + half } : null,
    left: rect.x0 - side >= 0 ? { x0: rect.x0 - side, y0: midY - half, x1: rect.x0, y1: midY + half } : null,
  };
  const hits = (z: Rect): number => others.filter((w) => overlaps(w, z)).length;
  if (zones.above && hits(zones.above) === 0) return 'above';
  let best: GlyphSide | null = null;
  let bestHits = Infinity;
  for (const s of ['right', 'left', 'above'] as const) {
    const z = zones[s];
    if (!z) continue;
    const n = hits(z);
    if (n < bestHits) {
      best = s;
      bestHits = n;
    }
  }
  // A box spanning the whole page with no room anywhere: use the right margin.
  return best ?? 'right';
}
