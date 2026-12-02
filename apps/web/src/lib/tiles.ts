/**
 * tiles.ts – pure geometry for cutting tall pages without one giant canvas.
 *
 * A source page (PDF page or image, scaled to PAGE_WIDTH) is split into
 * non-overlapping display bands of at most TILE_HEIGHT px. Each band is
 * rendered on its own canvas and shown as one page in the scan view.
 * The overlapping tiles sent to the vision model are composed from the bands
 * they cross, so no canvas is ever taller than TILE_HEIGHT.
 */

export const PAGE_WIDTH = 825;
export const TILE_HEIGHT = 2000;
export const TILE_OVERLAP = 100;
export const MAX_SLICES = 12;
export const MAX_PDF_PAGES = 8;
/** Upper bound on display pixels per file (all bands together). */
export const MAX_TOTAL_PIXELS = PAGE_WIDTH * TILE_HEIGHT * MAX_SLICES;

export interface Band {
  /** Index of the source page this band belongs to. */
  source: number;
  /** Top of the band in source-page pixels. */
  y: number;
  height: number;
}

/** Split a source page of `height` px into bands of at most TILE_HEIGHT. */
export function bandsFor(source: number, height: number): Band[] {
  const h = Math.max(1, Math.round(height));
  const out: Band[] = [];
  for (let y = 0; y < h; y += TILE_HEIGHT) out.push({ source, y, height: Math.min(TILE_HEIGHT, h - y) });
  return out;
}

/**
 * Bands for several source pages, stopping once the pixel budget is spent.
 * `truncated` is true when some of the input was left out.
 */
export function planBands(heights: number[], width = PAGE_WIDTH, maxPixels = MAX_TOTAL_PIXELS): { bands: Band[]; truncated: boolean } {
  const bands: Band[] = [];
  let pixels = 0;
  for (let s = 0; s < heights.length; s++) {
    for (const b of bandsFor(s, heights[s]!)) {
      if (pixels + width * b.height > maxPixels) return { bands, truncated: true };
      pixels += width * b.height;
      bands.push(b);
    }
  }
  return { bands, truncated: false };
}

export interface TilePart {
  /** Index into the band list. */
  band: number;
  /** Rows to copy, in band pixels. */
  srcY: number;
  height: number;
  /** Where the rows go in the tile. */
  dstY: number;
}

export interface TilePlan {
  height: number;
  parts: TilePart[];
  /** Band (display page) where the tile starts, used as the ghost's page hint. */
  page: number;
}

/** Overlapping model tiles for the given bands, each built from the bands it crosses. */
export function planTiles(bands: Band[]): TilePlan[] {
  const tiles: TilePlan[] = [];
  const step = TILE_HEIGHT - TILE_OVERLAP;
  const sources = [...new Set(bands.map((b) => b.source))];
  for (const source of sources) {
    const own = bands.map((b, i) => ({ b, i })).filter((x) => x.b.source === source);
    const last = own[own.length - 1]!;
    const total = last.b.y + last.b.height;
    for (let y = 0; y < total && tiles.length < MAX_SLICES; y += step) {
      const h = Math.min(TILE_HEIGHT, total - y);
      const parts: TilePart[] = [];
      for (const { b, i } of own) {
        const top = Math.max(y, b.y);
        const bottom = Math.min(y + h, b.y + b.height);
        if (bottom > top) parts.push({ band: i, srcY: top - b.y, height: bottom - top, dstY: top - y });
      }
      tiles.push({ height: h, parts, page: parts[0]!.band });
      if (y + h >= total) break;
    }
  }
  return tiles;
}
