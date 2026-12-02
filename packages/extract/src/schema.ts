/**
 * schema.ts – Zod schema for ExtractionResult validation.
 *
 * Used to validate the raw JSON coming from the vision model before
 * it enters the merge / engine pipeline.
 */

import { z } from 'zod';
import type { ExtractionResult, RawSliceResult } from './types.js';

const GhostCategoryEnum = z.enum([
  'occupancy',
  'missing-leg',
  'excluded',
  'vague-substitute',
  'conditional-charge',
  'price-volatility',
  'tax-treatment',
  'refund-risk',
  'contradiction',
]);

const HeaderFactsSchema = z.object({
  // Tiles below the header legitimately have none of these: empty = not on this tile.
  travellers: z.string(),
  roomType: z.string(),
  duration: z.string(),
  inclusions: z.array(z.string()),
  /** Empty string = no INR headline on this tile (unknown). */
  headline: z.string(),
});

const PricedLineSchema = z.object({
  label: z.string().min(1),
  amountAsWritten: z.string().min(1),
  sliceIndex: z.number().int().nonnegative(),
});

const ItineraryItemSchema = z.object({
  day: z.number().int().positive(),
  type: z.enum(['hotel', 'activity', 'transfer', 'meal', 'other']),
  text: z.string().min(1),
  sliceIndex: z.number().int().nonnegative(),
});

const DayTitleSchema = z.object({
  day: z.number().int().positive(),
  title: z.string().min(1),
  sliceIndex: z.number().int().nonnegative(),
});

const TermsSchema = z.object({
  exclusions: z.array(z.string()),
  cancellation: z.array(z.string()),
  surcharges: z.array(z.string()),
  /** Standard check-in time from terms. Empty string or null when not found. */
  standardCheckInTime: z.string().nullable().optional().transform((v) => v ?? null),
  /** Standard check-out time from terms. Empty string or null when not found. */
  standardCheckOutTime: z.string().nullable().optional().transform((v) => v ?? null),
});

const CandidateGhostSchema = z.object({
  category: GhostCategoryEnum,
  sourceText: z.string().min(1),
  sliceIndex: z.number().int().nonnegative(),
  reason: z.string().optional(),
});

export const RawSliceResultSchema = z.object({
  header: HeaderFactsSchema,
  pricedLines: z.array(PricedLineSchema),
  itinerary: z.array(ItineraryItemSchema),
  /** Day headings as written, e.g. "Osaka City Tour". Empty when none on this tile. */
  dayTitles: z.array(DayTitleSchema).optional().default([]),
  terms: TermsSchema,
  /** Marketing claims found verbatim in the quote. Empty array when none. */
  marketingClaims: z.array(z.string()).optional().default([]),
  candidateGhosts: z.array(CandidateGhostSchema),
});

export const ExtractionResultSchema = RawSliceResultSchema.extend({
  merged: z.boolean(),
});

/**
 * validateExtraction – parse and validate a raw model response.
 * Throws a ZodError if the response does not match the schema.
 */
export function validateExtraction(raw: unknown): RawSliceResult {
  return RawSliceResultSchema.parse(raw) as RawSliceResult;
}

/**
 * validateExtractionResult – parse and validate a full ExtractionResult
 * (including the `merged` field).
 */
export function validateExtractionResult(raw: unknown): ExtractionResult {
  return ExtractionResultSchema.parse(raw) as ExtractionResult;
}
