import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { bandsFor, planBands, planTiles, PAGE_WIDTH, TILE_HEIGHT, TILE_OVERLAP, MAX_SLICES, MAX_TOTAL_PIXELS } from '../src/lib/tiles.js';

describe('tiles', () => {
  it('a very tall page (825x12000) becomes bands no taller than TILE_HEIGHT', () => {
    const bands = bandsFor(0, 12_000);
    expect(bands.length).toBe(6);
    expect(bands.every((b) => b.height <= TILE_HEIGHT)).toBe(true);
    expect(bands.reduce((s, b) => s + b.height, 0)).toBe(12_000);
  });

  it('the real quote height (~14,676 px) gives 8 model tiles, each composed from at most two bands', () => {
    const { bands } = planBands([14_676]);
    const tiles = planTiles(bands);
    expect(tiles.length).toBe(8);
    for (const t of tiles) {
      expect(t.height).toBeLessThanOrEqual(TILE_HEIGHT);
      expect(t.parts.length).toBeLessThanOrEqual(2);
      expect(t.parts.reduce((s, p) => s + p.height, 0)).toBe(t.height);
    }
  });

  it('tiles cover every row of each page, overlap by TILE_OVERLAP, and stay within bounds', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 1, max: 20_000 }), { minLength: 1, maxLength: 8 }), (heights) => {
        const { bands } = planBands(heights);
        const tiles = planTiles(bands);
        expect(tiles.length).toBeLessThanOrEqual(MAX_SLICES);
        expect(bands.reduce((s, b) => s + PAGE_WIDTH * b.height, 0)).toBeLessThanOrEqual(MAX_TOTAL_PIXELS);
        for (const b of bands) expect(b.height).toBeLessThanOrEqual(TILE_HEIGHT);
        for (const t of tiles) {
          expect(t.height).toBeLessThanOrEqual(TILE_HEIGHT);
          let dst = 0;
          for (const p of t.parts) {
            expect(p.dstY).toBe(dst);
            expect(p.srcY + p.height).toBeLessThanOrEqual(bands[p.band]!.height);
            dst += p.height;
          }
          expect(dst).toBe(t.height);
        }
        // Untruncated single page: tiles start every TILE_HEIGHT - TILE_OVERLAP and reach the bottom.
        if (heights.length === 1 && tiles.length < MAX_SLICES) {
          const h = heights[0]!;
          expect(tiles.length).toBe(Math.max(1, Math.ceil((h - TILE_OVERLAP) / (TILE_HEIGHT - TILE_OVERLAP))));
        }
      }),
    );
  });

  it('stops at the pixel budget and reports truncation', () => {
    const { bands, truncated } = planBands([60_000]);
    expect(truncated).toBe(true);
    expect(bands.reduce((s, b) => s + PAGE_WIDTH * b.height, 0)).toBeLessThanOrEqual(MAX_TOTAL_PIXELS);
  });
});
