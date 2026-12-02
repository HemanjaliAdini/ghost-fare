/**
 * pages.ts – turn a PDF or image into base64 PNG tiles for the vision model.
 * Node only. Same geometry as the web app: 825 px wide pages, 2000 px tiles,
 * 100 px overlap, at most 12 tiles, at most 8 PDF pages.
 */
import { createCanvas, loadImage, Path2D, DOMMatrix, ImageData } from '@napi-rs/canvas';
import type { Canvas } from '@napi-rs/canvas';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

export const PAGE_WIDTH = 825;
export const TILE_HEIGHT = 2000;
export const TILE_OVERLAP = 100;
export const MAX_SLICES = 12;
export const MAX_PDF_PAGES = 8;
/** Upper bound on pixels rendered per file (all tiles together). */
export const MAX_TOTAL_PIXELS = PAGE_WIDTH * TILE_HEIGHT * MAX_SLICES;

export type InputKind = 'pdf' | 'image';

/** Detect the file type from the first bytes. Returns null for anything else. */
export function sniffKind(bytes: Uint8Array): InputKind | null {
  const b = bytes;
  if (b.length >= 5 && b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 && b[4] === 0x2d) return 'pdf';
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image';
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image';
  if (b.length >= 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return 'image';
  return null;
}

interface CanvasAndContext {
  canvas: Canvas | null;
  context: ReturnType<Canvas['getContext']> | null;
}

/**
 * pdf.js creates scratch canvases (for example to decode embedded images).
 * By default it loads its own nested copy of @napi-rs/canvas, and drawing a
 * canvas from one native copy onto a context from another segfaults Node.
 * This factory makes pdf.js use the same copy as our tile canvases.
 */
class SameCopyCanvasFactory {
  create(width: number, height: number): CanvasAndContext {
    if (width <= 0 || height <= 0) throw new Error('Invalid canvas size');
    const canvas = createCanvas(width, height);
    return { canvas, context: canvas.getContext('2d') };
  }
  reset(cc: CanvasAndContext, width: number, height: number): void {
    if (!cc.canvas) throw new Error('Canvas is not specified');
    if (width <= 0 || height <= 0) throw new Error('Invalid canvas size');
    cc.canvas.width = width;
    cc.canvas.height = height;
  }
  destroy(cc: CanvasAndContext): void {
    if (cc.canvas) {
      cc.canvas.width = 0;
      cc.canvas.height = 0;
    }
    cc.canvas = null;
    cc.context = null;
  }
}

/** Render a PDF straight to tiles. Each tile has its own canvas, never taller than TILE_HEIGHT. */
async function pdfToSlices(bytes: Uint8Array): Promise<{ slices: string[]; notice: string | null }> {
  // pdf.js must see the same Path2D/DOMMatrix classes as the canvas it draws on,
  // so install them before it loads. Without this, text fails to render.
  const g = globalThis as Record<string, unknown>;
  g['Path2D'] ??= Path2D;
  g['DOMMatrix'] ??= DOMMatrix;
  g['ImageData'] ??= ImageData;
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  // pdf.js prints warnings with console.log, which would corrupt the stdio
  // protocol stream, so run it at verbosity 0 (errors only).
  const fonts = join(dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json')), 'standard_fonts') + '/';
  const pdf = await pdfjs.getDocument({
    data: new Uint8Array(bytes),
    isEvalSupported: false,
    verbosity: 0,
    standardFontDataUrl: fonts,
    CanvasFactory: SameCopyCanvasFactory,
  }).promise;
  const count = Math.min(pdf.numPages, MAX_PDF_PAGES);
  const slices: string[] = [];
  const step = TILE_HEIGHT - TILE_OVERLAP;
  let pixels = 0;
  for (let n = 1; n <= count && slices.length < MAX_SLICES && pixels < MAX_TOTAL_PIXELS; n++) {
    const page = await pdf.getPage(n);
    const base = page.getViewport({ scale: 1 });
    const viewport = page.getViewport({ scale: PAGE_WIDTH / base.width });
    const width = Math.round(viewport.width);
    const height = Math.round(viewport.height);
    if (width <= 0 || height <= 0) continue;
    for (let y = 0; y < height && slices.length < MAX_SLICES && pixels < MAX_TOTAL_PIXELS; y += step) {
      const h = Math.min(TILE_HEIGHT, height - y);
      pixels += width * h;
      const canvas = createCanvas(width, h);
      await page.render({
        canvasContext: canvas.getContext('2d') as never,
        viewport,
        transform: [1, 0, 0, 1, 0, -y],
      }).promise;
      slices.push(canvas.toBuffer('image/png').toString('base64'));
      if (y + h >= height) break;
    }
    page.cleanup();
  }
  await pdf.destroy();
  return { slices, notice: pdf.numPages > count ? `Only the first ${count} pages were read.` : null };
}

/** Decode an image and draw it straight into tiles, so no canvas is taller than TILE_HEIGHT. */
async function imageToSlices(bytes: Uint8Array): Promise<string[]> {
  const img = await loadImage(Buffer.from(bytes));
  const scale = PAGE_WIDTH / img.width;
  const height = Math.max(1, Math.round(img.height * scale));
  const step = TILE_HEIGHT - TILE_OVERLAP;
  const slices: string[] = [];
  for (let y = 0; y < height && slices.length < MAX_SLICES; y += step) {
    const h = Math.min(TILE_HEIGHT, height - y);
    const tile = createCanvas(PAGE_WIDTH, h);
    tile.getContext('2d').drawImage(img, 0, y / scale, img.width, h / scale, 0, 0, PAGE_WIDTH, h);
    slices.push(tile.toBuffer('image/png').toString('base64'));
    if (y + h >= height) break;
  }
  return slices;
}

/** PDF or image bytes to base64 PNG tiles. Throws Error with a plain message. */
export async function bytesToSlices(bytes: Uint8Array): Promise<{ slices: string[]; notice: string | null }> {
  const kind = sniffKind(bytes);
  if (kind === null) throw new Error('The file is not a PDF, PNG, JPG or WebP image.');
  try {
    if (kind === 'pdf') {
      return await pdfToSlices(bytes);
    }
    return { slices: await imageToSlices(bytes), notice: null };
  } catch {
    throw new Error('The file could not be read as a PDF or image.');
  }
}
