/**
 * upload-messages.ts – the words shown when a file cannot be read, and the
 * small checks behind them. Pure (no DOM), so every message path is unit-tested.
 * Tone: say what happened and what to try next. Never blame the traveller.
 */

/** The largest request body /api/extract accepts. */
export const MAX_REQUEST_BYTES = 4 * 1024 * 1024;

/** An error whose message is already fit to show. */
export class UploadError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UploadError';
  }
}

export const HEIC_MESSAGE =
  'This browser cannot open HEIC photos. Please export the photo as JPG, or save the quote as a PDF, and upload that.';
export const PASSWORD_MESSAGE =
  'This PDF is password-protected. Please save an unlocked copy (print to PDF works) and upload that.';
export const CORRUPT_MESSAGE =
  'This file could not be opened. It may be damaged or not a real PDF. Please export the quote again as a PDF or a JPG.';
export const IMAGE_MESSAGE =
  'This image could not be opened. Please export it as JPG or PNG, or save the quote as a PDF.';
export const GENERIC_MESSAGE = 'Something went wrong reading that file. Please try a PDF or a JPG of the quote.';
export const NOT_A_QUOTE_MESSAGE =
  'This doesn’t look like a travel quote. Ghost Fare looks for prices, hotels and a day-by-day plan, and found no prices in this file. Please upload the quote itself.';
export const UNSUPPORTED_MESSAGE = 'Please choose a PDF or an image (PNG, JPG).';

interface FileLike {
  name: string;
  type: string;
}

export const isHeic = (f: FileLike): boolean => /^image\/hei[cf]/i.test(f.type) || /\.hei[cf]$/i.test(f.name);

export const isPdf = (f: FileLike): boolean => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);

/** Images the reader will try to open. HEIC is included: the browser decides if it can decode it. */
export const isImageFile = (f: FileLike): boolean =>
  f.type.startsWith('image/') || /\.(?:png|jpe?g|webp|gif|bmp|hei[cf])$/i.test(f.name);

/** Message for an error thrown while opening a file. */
export function loadErrorMessage(err: unknown, file: FileLike): string {
  if (err instanceof UploadError) return err.message;
  const name = err instanceof Error ? err.name : '';
  const text = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (name === 'PasswordException' || /password/i.test(text)) return PASSWORD_MESSAGE;
  if (isHeic(file)) return HEIC_MESSAGE;
  if (isPdf(file)) return CORRUPT_MESSAGE;
  if (isImageFile(file)) return IMAGE_MESSAGE;
  return GENERIC_MESSAGE;
}

/** "Only the first 8 of 12 pages were read." or null when every page was read. */
export function pageCapNotice(total: number, cap: number): string | null {
  return total > cap ? `Only the first ${cap} of ${total} pages were read.` : null;
}

const mb = (bytes: number): string => (bytes / (1024 * 1024)).toFixed(1);

/** Friendly size message with the measured size and the limit. */
export function oversizeMessage(bytes: number, limit = MAX_REQUEST_BYTES): string {
  return `This page is ${mb(bytes)} MB after compression and the limit is ${mb(limit)} MB. Please upload a smaller file: a JPG of 1 to 2 MB, or a PDF with fewer pages.`;
}

/** Same hint without a measured size, for a rejection that comes back from the server. */
export const OVERSIZE_FROM_SERVER =
  'A page in this file is larger than 4 MB after compression. Please upload a smaller file: a JPG of 1 to 2 MB, or a PDF with fewer pages.';

/** base64 text is about as long as the request it adds. Returns a message if any one slice cannot be sent. */
export function checkSliceSizes(slices: readonly string[], limit = MAX_REQUEST_BYTES): string | null {
  const biggest = slices.reduce((m, s) => Math.max(m, s.length), 0);
  return biggest > limit ? oversizeMessage(biggest, limit) : null;
}

/** What a failed request means to the traveller. */
export function statusMessage(status: number): { reason: string; retryable: boolean } {
  if (status === 429) return { reason: 'The reader is busy right now (rate limit).', retryable: true };
  if (status === 413) return { reason: OVERSIZE_FROM_SERVER, retryable: false };
  if (status === 400) return { reason: 'The reader could not accept this file. Please try a PDF or a JPG of the quote.', retryable: false };
  return { reason: 'The reader is not available right now.', retryable: true };
}

/**
 * Scale that fits an image of `width` px to the page width. A photo with no width
 * (a failed decode) is an error with a message, not a crash. Wide, tall, tiny and
 * rotated photos all give a finite scale.
 */
export function scaleForWidth(width: number, pageWidth: number): number {
  if (!Number.isFinite(width) || width <= 0) throw new UploadError(IMAGE_MESSAGE);
  return pageWidth / width;
}

interface Extractionish {
  header?: { headline?: string };
  pricedLines?: Array<{ amountAsWritten?: string }>;
}

/** A quote shows prices. No price in the headline or in any priced line means the file is something else. */
export function looksLikeTravelQuote(ex: Extractionish): boolean {
  const priced = (ex.pricedLines ?? []).some((l) => /\d/.test(l.amountAsWritten ?? ''));
  return priced || /\d/.test(ex.header?.headline ?? '');
}
