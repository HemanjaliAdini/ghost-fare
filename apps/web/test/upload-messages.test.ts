/**
 * upload-messages.test.ts – R2.6: every message path for a file that cannot be read,
 * and the zero-ghost badge text (R2.4). No DOM needed.
 */
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  UploadError, MAX_REQUEST_BYTES, HEIC_MESSAGE, PASSWORD_MESSAGE, CORRUPT_MESSAGE, IMAGE_MESSAGE, GENERIC_MESSAGE,
  NOT_A_QUOTE_MESSAGE, UNSUPPORTED_MESSAGE, OVERSIZE_FROM_SERVER,
  isHeic, isPdf, isImageFile, loadErrorMessage, pageCapNotice, oversizeMessage, checkSliceSizes, statusMessage,
  scaleForWidth, looksLikeTravelQuote,
} from '../src/lib/upload-messages.js';
import { badgeState, pendingNote, NO_GHOSTS_TEXT } from '../src/lib/haunt.js';
import { planBands, planTiles, PAGE_WIDTH, TILE_HEIGHT, MAX_PDF_PAGES } from '../src/lib/tiles.js';
import { MAX_BODY_BYTES } from '../src/lib/batch.js';

const file = (name: string, type = ''): { name: string; type: string } => ({ name, type });
const named = (name: string, message = ''): Error => Object.assign(new Error(message), { name });

describe('file kinds', () => {
  it('knows HEIC by type or by extension', () => {
    expect(isHeic(file('IMG_1.HEIC', 'image/heic'))).toBe(true);
    expect(isHeic(file('IMG_1.heif'))).toBe(true);
    expect(isHeic(file('quote.jpg', 'image/jpeg'))).toBe(false);
  });
  it('knows PDFs and images', () => {
    expect(isPdf(file('q.pdf'))).toBe(true);
    expect(isPdf(file('q', 'application/pdf'))).toBe(true);
    expect(isImageFile(file('q.heic'))).toBe(true);
    expect(isImageFile(file('q.webp'))).toBe(true);
    expect(isImageFile(file('q.docx'))).toBe(false);
  });
});

describe('R2.6 a file that cannot be read', () => {
  it('password-protected PDF', () => {
    expect(loadErrorMessage(named('PasswordException', 'No password given'), file('q.pdf'))).toBe(PASSWORD_MESSAGE);
    expect(loadErrorMessage(new Error('Incorrect Password'), file('q.pdf'))).toBe(PASSWORD_MESSAGE);
    expect(PASSWORD_MESSAGE).toMatch(/password-protected/);
  });
  it('corrupt PDF', () => {
    expect(loadErrorMessage(named('InvalidPDFException', 'Invalid PDF structure.'), file('q.pdf'))).toBe(CORRUPT_MESSAGE);
    expect(loadErrorMessage(named('MissingPDFException'), file('q.pdf'))).toBe(CORRUPT_MESSAGE);
    expect(loadErrorMessage(new Error('boom'), file('q', 'application/pdf'))).toBe(CORRUPT_MESSAGE);
  });
  it('HEIC the browser cannot decode', () => {
    const e = new DOMException('The source image cannot be decoded', 'InvalidStateError');
    expect(loadErrorMessage(e, file('IMG_0001.HEIC', 'image/heic'))).toBe(HEIC_MESSAGE);
    expect(HEIC_MESSAGE).toMatch(/export the photo as JPG/);
    expect(HEIC_MESSAGE).toMatch(/PDF/);
  });
  it('another image that cannot be decoded', () => {
    expect(loadErrorMessage(new Error('bad'), file('q.png', 'image/png'))).toBe(IMAGE_MESSAGE);
  });
  it('an unsupported file type', () => {
    expect(loadErrorMessage(new UploadError(UNSUPPORTED_MESSAGE), file('q.docx'))).toBe(UNSUPPORTED_MESSAGE);
    expect(loadErrorMessage('???', file('q.docx'))).toBe(GENERIC_MESSAGE);
    expect(loadErrorMessage(undefined, file('q.docx'))).toBe(GENERIC_MESSAGE);
  });
  it('an error that already has a friendly message is passed through', () => {
    expect(loadErrorMessage(new UploadError('Custom words.'), file('q.pdf'))).toBe('Custom words.');
  });
  it('property: no message ever shows a stack, a file path or the raw error text', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 60 }), fc.constantFrom('q.pdf', 'q.jpg', 'q.heic', 'q.txt'), (noise, name) => {
        const msg = `ZQ${noise.replace(/password/gi, '')}QZ`;
        const out = loadErrorMessage(new Error(msg), file(name));
        expect(out).not.toContain(msg);
        expect(out.length).toBeGreaterThan(20);
      }),
      { numRuns: 100 },
    );
  });
});

describe('R2.6 too many pages', () => {
  it('says how many were read', () => {
    expect(pageCapNotice(12, MAX_PDF_PAGES)).toBe(`Only the first ${MAX_PDF_PAGES} of 12 pages were read.`);
  });
  it('says nothing when every page was read', () => {
    expect(pageCapNotice(MAX_PDF_PAGES, MAX_PDF_PAGES)).toBeNull();
    expect(pageCapNotice(1, MAX_PDF_PAGES)).toBeNull();
  });
});

describe('R2.6 file over 4 MB after compression', () => {
  it('gives the size and the limit with a hint', () => {
    const msg = oversizeMessage(5 * 1024 * 1024 + 300_000);
    expect(msg).toContain('5.3 MB');
    expect(msg).toContain('4.0 MB');
    expect(msg).toMatch(/JPG of 1 to 2 MB|fewer pages/);
  });
  it('checks each slice against the request limit', () => {
    expect(checkSliceSizes(['a'.repeat(1000), 'b'.repeat(2000)])).toBeNull();
    expect(checkSliceSizes([])).toBeNull();
    expect(checkSliceSizes(['a'.repeat(MAX_REQUEST_BYTES)])).toBeNull();
    expect(checkSliceSizes(['a'.repeat(MAX_REQUEST_BYTES + 1)])).toMatch(/after compression/);
  });
  it('the web limit matches the server limit', () => {
    expect(MAX_REQUEST_BYTES).toBe(4 * 1024 * 1024);
    expect(MAX_BODY_BYTES).toBeLessThan(MAX_REQUEST_BYTES);
  });
  it('maps a 413 from the server to the same hint and does not retry', () => {
    expect(statusMessage(413)).toEqual({ reason: OVERSIZE_FROM_SERVER, retryable: false });
    expect(OVERSIZE_FROM_SERVER).toMatch(/4 MB/);
  });
  it('maps the other statuses', () => {
    expect(statusMessage(429).retryable).toBe(true);
    expect(statusMessage(429).reason).toMatch(/busy/);
    expect(statusMessage(400).retryable).toBe(false);
    expect(statusMessage(500).retryable).toBe(true);
    expect(statusMessage(503).reason).toMatch(/not available/);
  });
});

describe('R2.6 a document that is not a quote', () => {
  it('no prices anywhere', () => {
    expect(looksLikeTravelQuote({ header: { headline: '' }, pricedLines: [] })).toBe(false);
    expect(looksLikeTravelQuote({ header: { headline: 'Invoice' }, pricedLines: [{ amountAsWritten: 'n/a' }] })).toBe(false);
    expect(looksLikeTravelQuote({})).toBe(false);
  });
  it('a price in a line or in the headline', () => {
    expect(looksLikeTravelQuote({ header: { headline: '' }, pricedLines: [{ amountAsWritten: '₹5,000' }] })).toBe(true);
    expect(looksLikeTravelQuote({ header: { headline: '₹1,36,654 / person' }, pricedLines: [] })).toBe(true);
  });
  it('the message says what to do', () => {
    expect(NOT_A_QUOTE_MESSAGE).toMatch(/doesn’t look like a travel quote/);
  });
});

describe('R2.6 rotated, skewed and odd phone photos pass through', () => {
  it('gives a finite scale for any real width and an error with a message for none', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20_000 }), (w) => {
        const s = scaleForWidth(w, PAGE_WIDTH);
        expect(Number.isFinite(s)).toBe(true);
        expect(s).toBeGreaterThan(0);
      }),
    );
    for (const w of [0, -5, NaN, Infinity]) expect(() => scaleForWidth(w, PAGE_WIDTH)).toThrow(UploadError);
    try {
      scaleForWidth(0, PAGE_WIDTH);
    } catch (e) {
      expect(loadErrorMessage(e, file('p.jpg', 'image/jpeg'))).toBe(IMAGE_MESSAGE);
    }
  });
  it('a landscape, a tiny and a very tall photo all plan bands and tiles without error', () => {
    for (const [w, h] of [[4000, 1500], [3, 3], [300, 9000], [2000, 2000]] as const) {
      const scale = scaleForWidth(w, PAGE_WIDTH);
      const plan = planBands([h * scale]);
      expect(plan.bands.length).toBeGreaterThan(0);
      for (const b of plan.bands) {
        expect(b.height).toBeGreaterThan(0);
        expect(b.height).toBeLessThanOrEqual(TILE_HEIGHT);
      }
      expect(planTiles(plan.bands).length).toBeGreaterThan(0);
    }
  });
  it('property: any photo size plans valid bands', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 12_000 }), fc.integer({ min: 1, max: 30_000 }), (w, h) => {
        const plan = planBands([h * scaleForWidth(w, PAGE_WIDTH)]);
        for (const b of plan.bands) expect(Number.isFinite(b.y) && b.height >= 1).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});

describe('R2.4 zero-ghost scan view', () => {
  it('the badge says no ghosts were found', () => {
    expect(badgeState(0, 0, 0)).toEqual({ text: 'No ghosts found in this quote' });
    expect(NO_GHOSTS_TEXT).toBe('No ghosts found in this quote');
  });
  it('the badge is unchanged when there are ghosts', () => {
    expect(badgeState(5, 0, 5)).toEqual({ text: 'Summoning ghosts…' });
    expect(badgeState(5, 5, 0)).toEqual({ text: 'No open ghosts' });
    expect(badgeState(5, 3, 3)).toEqual({ open: 3 });
    expect(badgeState(5, 5, 2)).toEqual({ open: 2 });
  });
  it('the pending note names a missing part, not a ghost, when there are no ghosts', () => {
    expect(pendingNote(0, 1)).toBe('1 part of the price is not stated in the quote. An unknown cost is never counted as zero.');
    expect(pendingNote(0, 3)).toMatch(/^3 parts of the price are not stated/);
    expect(pendingNote(4, 1)).toBe('1 ghost stands between you and it. An unknown cost is never counted as zero.');
    expect(pendingNote(4, 2)).toMatch(/^2 ghosts stand between you and it/);
  });
});
