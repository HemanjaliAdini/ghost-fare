/**
 * @ghost-fare/extract – public API
 *
 * Vision-model extraction layer. Sends image tiles to Gemini, validates the
 * response, merges overlapping tiles, and runs a second audit pass.
 *
 * The actual network call is in api/extract.ts (Vercel).
 * This package provides pure functions used by both the API and scripts.
 */

export type {
  HeaderFacts,
  PricedLine,
  ItineraryItem,
  Terms,
  CandidateGhost,
  ExtractionResult,
  RawSliceResult,
} from './types.js';

export { SYSTEM_PROMPT, EXTRACTION_SCHEMA, AUDIT_SYSTEM_PROMPT, AUDIT_SCHEMA } from './prompt.js';

export { validateExtraction, validateExtractionResult, RawSliceResultSchema, ExtractionResultSchema } from './schema.js';

export { mergeSliceResults, isInrHeadline } from './merge.js';

export { runAuditPass, mergeAuditGhosts } from './audit.js';

export { extractFromSlices, scrubKey, MODEL_PRIMARY, MODEL_FALLBACK } from './gemini.js';
export type { ImageSlice } from './gemini.js';
