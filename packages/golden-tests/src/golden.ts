/**
 * golden.ts – the golden ghosts G1–G11 from .kiro/specs/ghost-scan/requirements.md,
 * and a function that checks them against a fixture. Shared by the golden test and
 * scripts/golden-report.ts so the report and the tests cannot drift apart.
 *
 * A golden ghost counts as "found" when a ghost in the session (model candidates
 * plus deterministic engine rules, exactly what the app shows) has the right
 * category and, where the pattern list is non-empty, source text or question
 * matching one of the patterns.
 */
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { newSession } from '../../engine/src/session.js';
import type { Extraction, UiGhost } from '../../engine/src/session.js';
import type { GhostCategory } from '../../engine/src/types.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');

export type QuoteName = 'quote-a' | 'quote-b' | 'quote-c';
export const QUOTES: Array<{ name: QuoteName; title: string }> = [
  { name: 'quote-a', title: 'A (6N)' },
  { name: 'quote-b', title: 'B (6N-1)' },
  { name: 'quote-c', title: 'C (8N)' },
];

export interface Golden {
  id: string;
  description: string;
  /** Quotes the requirements expect this ghost in. */
  expectedIn: QuoteName[];
  categories: GhostCategory[];
  /** Matched against the ghost's source text. Empty = category alone is enough. */
  patterns: RegExp[];
}

const ALL: QuoteName[] = ['quote-a', 'quote-b', 'quote-c'];

export const GOLDEN: Golden[] = [
  { id: 'G1', description: 'Occupancy: "2 Adults", "1 Double Bed" priced for two', expectedIn: ALL, categories: ['occupancy'], patterns: [] },
  { id: 'G2', description: 'Shinkansen pickup with no train ticket', expectedIn: ALL, categories: ['missing-leg'], patterns: [/shinkansen/i, /hotel.*station/i, /station.*hotel/i] },
  { id: 'G3', description: 'Day 8 "Osaka City Tour" but pick up and drop at Hiroshima station; no train listed', expectedIn: ['quote-c'], categories: ['missing-leg', 'contradiction'], patterns: [/hiroshima\s+station/i] },
  { id: 'G4', description: '"No hidden costs" vs the exclusions list', expectedIn: ALL, categories: ['contradiction'], patterns: [/transparent/i, /no hidden/i, /hidden cost/i, /hidden charge/i] },
  { id: 'G5', description: 'Headline "inclusive of taxes" vs GST and TCS', expectedIn: ALL, categories: ['tax-treatment'], patterns: [/inclusive of (all )?(applicable )?taxes/i, /\bgst\b/i, /\btcs\b/i, /land cost/i, /\/\s*person|per person/i] },
  { id: 'G6', description: 'Visa ₹5,000 for 2 adults, no breakdown', expectedIn: ALL, categories: ['tax-treatment', 'excluded'], patterns: [/visa/i, /5[,.]?000/, /consulate/i, /vfs/i] },
  { id: 'G7', description: 'Night-pickup surcharge and 10-hour overtime', expectedIn: ALL, categories: ['conditional-charge'], patterns: [/22:00/, /07:29/, /overtime/i, /10 hours/i, /surcharge/i] },
  { id: 'G8', description: '"Airfare unless mentioned in the inclusion"', expectedIn: ALL, categories: ['excluded'], patterns: [/airfare/i, /flights?/i, /air ticket/i] },
  { id: 'G9', description: 'Check-out 12:00 PM in the itinerary vs 10 AM in the terms', expectedIn: ALL, categories: ['contradiction'], patterns: [/check.?out/i, /10\s*am/i, /12[:.]00/i, /noon/i] },
  { id: 'G10', description: '25% cancellation charge, no refund within 20 days, visa and TCS non-refundable', expectedIn: ALL, categories: ['refund-risk'], patterns: [/25%/, /20 days/i, /no refund/i, /\btcs\b/i] },
  { id: 'G11', description: '"or Similar" hotels', expectedIn: ALL, categories: ['vague-substitute'], patterns: [/similar/i] },
];

export function loadFixture(name: QuoteName): Extraction {
  return JSON.parse(readFileSync(join(ROOT, 'fixtures', `${name}.json`), 'utf8')) as Extraction;
}

export interface GoldenResult {
  golden: Golden;
  found: boolean;
  /** Label the app shows on the matching ghost, e.g. "Missing leg", plus a short source snippet. */
  matched: string | null;
}

export function ghostsFor(name: QuoteName): UiGhost[] {
  return newSession(loadFixture(name)).ghosts;
}

export function checkGolden(name: QuoteName, golden: Golden, ghosts: UiGhost[] = ghostsFor(name)): GoldenResult {
  const hit = ghosts.find(
    (g) =>
      golden.categories.includes(g.category) &&
      (golden.patterns.length === 0 || golden.patterns.some((p) => p.test(g.sourceText))),
  );
  const snippet = hit ? hit.sourceText.replace(/\s+/g, ' ').slice(0, 60) : '';
  return { golden, found: hit !== undefined, matched: hit ? `${hit.label}: “${snippet}${hit.sourceText.length > 60 ? '…' : ''}”` : null };
}
