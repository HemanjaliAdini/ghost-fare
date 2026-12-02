/**
 * upload.ts – browser-side file handling: PDF/image → display bands → slices,
 * the call to /api/extract, and OCR word boxes (tesseract.js, loaded lazily).
 */
import type { Extraction } from './model.js';
import type { PageWords } from './match.js';
import {
  PAGE_WIDTH, TILE_HEIGHT, MAX_PDF_PAGES, planBands, planTiles, type Band,
} from './tiles.js';

export { PAGE_WIDTH };

export interface LoadedPages {
  /** One canvas per display band, none taller than TILE_HEIGHT. */
  canvases: HTMLCanvasElement[];
  bands: Band[];
  urls: string[];
  notice: string | null;
}

function canvasFrom(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return c;
}

const toUrl = (c: HTMLCanvasElement): Promise<string> =>
  new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(URL.createObjectURL(b)) : reject(new Error('Could not encode page'))), 'image/png'),
  );

const PARTIAL = 'Only the first part of this file was read.';

/**
 * Render the file into display bands. A very tall page (the real quotes are a
 * single image-only page about 15,000 px tall) is rendered band by band with a
 * vertical offset, so the browser never allocates one huge canvas.
 */
export async function loadPages(file: File, onProgress: (msg: string) => void): Promise<LoadedPages> {
  const canvases: HTMLCanvasElement[] = [];
  let bands: Band[] = [];
  const notices: string[] = [];

  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name)) {
    const pdfjs = await import('pdfjs-dist');
    const worker = (await import('pdfjs-dist/build/pdf.worker.min.mjs?url')).default;
    pdfjs.GlobalWorkerOptions.workerSrc = worker;
    const pdf = await pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) }).promise;
    const count = Math.min(pdf.numPages, MAX_PDF_PAGES);
    if (pdf.numPages > count) notices.push(`Only the first ${count} pages were read.`);
    const pages = [];
    for (let n = 1; n <= count; n++) {
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      pages.push({ page, viewport: page.getViewport({ scale: PAGE_WIDTH / base.width }) });
    }
    const plan = planBands(pages.map((p) => p.viewport.height));
    if (plan.truncated) notices.push(PARTIAL);
    bands = plan.bands;
    for (let i = 0; i < bands.length; i++) {
      const b = bands[i]!;
      const { page, viewport } = pages[b.source]!;
      onProgress(`Rendering part ${i + 1} of ${bands.length}…`);
      const canvas = canvasFrom(PAGE_WIDTH, b.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas is not available');
      await page.render({ canvasContext: ctx, viewport, transform: [1, 0, 0, 1, 0, -b.y] }).promise;
      canvases.push(canvas);
    }
    await pdf.destroy();
  } else if (file.type.startsWith('image/')) {
    onProgress('Reading image…');
    const bmp = await createImageBitmap(file);
    const scale = PAGE_WIDTH / bmp.width;
    const plan = planBands([bmp.height * scale]);
    if (plan.truncated) notices.push(PARTIAL);
    bands = plan.bands;
    for (const b of bands) {
      const canvas = canvasFrom(PAGE_WIDTH, b.height);
      canvas.getContext('2d')?.drawImage(bmp, 0, b.y / scale, bmp.width, b.height / scale, 0, 0, PAGE_WIDTH, b.height);
      canvases.push(canvas);
    }
    bmp.close();
  } else {
    throw new Error('Please choose a PDF or an image (PNG, JPG).');
  }
  const urls: string[] = [];
  for (const c of canvases) urls.push(await toUrl(c));
  return { canvases, bands, urls, notice: notices.length ? notices.join(' ') : null };
}

/**
 * Overlapping tiles for the vision model, composed from the display bands.
 * Returns base64 PNGs and, for each tile, the display page it starts on.
 */
export function sliceCanvases(loaded: Pick<LoadedPages, 'canvases' | 'bands'>): { slices: string[]; pageOfSlice: number[] } {
  const slices: string[] = [];
  const pageOfSlice: number[] = [];
  for (const t of planTiles(loaded.bands)) {
    const tile = canvasFrom(PAGE_WIDTH, Math.min(TILE_HEIGHT, t.height));
    const ctx = tile.getContext('2d');
    for (const part of t.parts) {
      const src = loaded.canvases[part.band]!;
      ctx?.drawImage(src, 0, part.srcY, src.width, part.height, 0, part.dstY, src.width, part.height);
    }
    slices.push(tile.toDataURL('image/png').split(',')[1] ?? '');
    pageOfSlice.push(t.page);
  }
  return { slices, pageOfSlice };
}

export type ExtractOutcome = { ok: true; result: Extraction } | { ok: false; reason: string };

function looksLikeExtraction(x: unknown): x is Extraction {
  const r = x as Partial<Extraction> | null;
  return !!r && typeof r === 'object' && !!r.header && Array.isArray(r.candidateGhosts) && Array.isArray(r.pricedLines);
}

export async function postExtract(slices: string[], pageOfSlice: number[]): Promise<ExtractOutcome> {
  try {
    const res = await fetch('/api/extract', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ slices }),
    });
    if (res.status === 429) return { ok: false, reason: 'The reader is busy right now (rate limit).' };
    if (!res.ok) return { ok: false, reason: 'The reader is not available right now.' };
    const json: unknown = await res.json();
    const fb = json as { fallback?: boolean; message?: unknown } | null;
    if (fb?.fallback) {
      return {
        ok: false,
        reason: typeof fb.message === 'string' ? fb.message : 'The reader could not read this file right now.',
      };
    }
    if (!looksLikeExtraction(json)) return { ok: false, reason: 'The reader sent back something unexpected.' };
    // Ghosts carry the tile index; the UI works in pages.
    const mapIdx = (i: number): number => pageOfSlice[i] ?? 0;
    return {
      ok: true,
      result: {
        ...json,
        candidateGhosts: json.candidateGhosts.map((g) => ({ ...g, sliceIndex: mapIdx(g.sliceIndex) })),
      },
    };
  } catch {
    return { ok: false, reason: 'The reader could not be reached.' };
  }
}

/** OCR every page in the browser to get word boxes. Tesseract is loaded only when needed. */
export async function ocrPages(canvases: HTMLCanvasElement[], onProgress: (msg: string) => void): Promise<PageWords[]> {
  const { createWorker } = await import('tesseract.js');
  const worker = await createWorker('eng');
  const out: PageWords[] = [];
  try {
    for (let i = 0; i < canvases.length; i++) {
      onProgress(`Finding the exact wording on page ${i + 1} of ${canvases.length}…`);
      const c = canvases[i]!;
      const res = await worker.recognize(c, {}, { blocks: true });
      const words: PageWords['words'] = [];
      for (const b of res.data.blocks ?? [])
        for (const p of b.paragraphs)
          for (const l of p.lines)
            for (const w of l.words)
              if (w.confidence > 30) words.push({ t: w.text, x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 });
      out.push({ page: i, width: c.width, height: c.height, words });
    }
  } finally {
    await worker.terminate();
  }
  return out;
}
