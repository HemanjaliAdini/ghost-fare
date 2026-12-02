/**
 * schemas.ts – input schemas for the four tools (zod).
 * The SDK validates tool input against these before a handler runs.
 */
import { z } from 'zod';

export const COMPONENT_KEYS = ['land', 'airfare', 'visa', 'gst', 'tcs', 'transfers', 'tickets'] as const;

const quoteObject = z
  .record(z.string(), z.unknown())
  .describe('A structured quote: the same shape as fixtures/quote-a.json (an extraction result).');

const quotePath = z
  .string()
  .min(1)
  .describe('Local path to a structured quote saved as a .json file. Use this instead of pasting the quote.');

export const AnswerSchema = z.object({
  component: z.enum(COMPONENT_KEYS).describe('The price component the agency has replied about.'),
  kind: z.enum(['amount', 'included']).describe('"amount" when the agency gave a price; "included" when it confirmed the item is included.'),
  rupees: z
    .string()
    .optional()
    .describe('Whole rupees as the agency wrote them, for example "98,500". Required when kind is "amount".'),
});

export const assessShape = {
  quote: quoteObject.optional(),
  path: quotePath.optional(),
  answers: z.array(AnswerSchema).max(20).optional().describe("The agency's confirmed answers, if any."),
};

export const diffShape = {
  quoteA: quoteObject.optional(),
  pathA: quotePath.optional(),
  quoteB: quoteObject.optional(),
  pathB: quotePath.optional(),
};

export const extractShape = {
  path: z.string().min(1).optional().describe('Local path to a PDF, PNG, JPG or WebP quote.'),
  base64: z.string().min(1).optional().describe('The file as base64, when there is no local path.'),
};

export const draftShape = assessShape;
