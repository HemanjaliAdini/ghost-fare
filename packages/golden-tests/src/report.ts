/**
 * report.ts – builds the golden report tables (the 31 golden checks and the real-traveller checks).
 * Shared by scripts/golden-report.ts and the golden test, so the report cannot drift from the tests.
 */
import { GOLDEN, QUOTES, REAL_TRAVELLER, checkGolden, checkRealTraveller, ghostsFor } from './golden.js';

const esc = (s: string): string => s.replace(/\|/g, '\\|');

export function buildReport(): { markdown: string; expected: number; found: number } {
  const rows: string[] = [];
  let expected = 0;
  let found = 0;
  const perQuote = new Map(QUOTES.map((q) => [q.name, ghostsFor(q.name)] as const));
  for (const g of GOLDEN) {
    for (const q of QUOTES) {
      if (!g.expectedIn.includes(q.name)) continue;
      const r = checkGolden(q.name, g, perQuote.get(q.name));
      expected++;
      if (r.found) found++;
      rows.push(`| ${g.id} | ${esc(g.description)} | ${q.title} | ${r.found ? 'yes' : '**no**'} | ${r.matched ? esc(r.matched) : '—'} |`);
    }
  }
  const markdown = [
    '| Ghost | Description | Expected in | Found | Matched ghost label |',
    '|---|---|---|---|---|',
    ...rows,
    '',
    `Found ${found} of ${expected} expected ghost checks.`,
  ].join('\n');
  return { markdown, expected, found };
}

const snippet = (s: string, n = 70): string => {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n)}…` : t;
};

/** The "Real-traveller checks" table: which of R1.1 to R1.11 fire on quotes A, B and C, and on what wording. */
export function buildRealTravellerReport(): { markdown: string; firing: number; unexpected: number } {
  const perQuote = new Map(QUOTES.map((q) => [q.name, ghostsFor(q.name)] as const));
  const rows: string[] = [];
  let firing = 0;
  let unexpected = 0;
  for (const c of REAL_TRAVELLER) {
    for (const q of QUOTES) {
      const r = checkRealTraveller(q.name, c, perQuote.get(q.name));
      const should = c.expectedIn.includes(q.name);
      if (r.fires !== should) unexpected++;
      if (!r.fires) continue;
      firing++;
      for (const g of r.ghosts) {
        // A merged ghost lists every source, so the table still shows each place the rule cites.
        // R1.9 is attached to the price-change ghost's first wording only; its other sources come from the model.
        for (const src of c.rule === 'R1.9' ? g.sources.slice(0, 1) : g.sources) {
          const merged = g.pageHint !== null && c.rule === 'R1.9' ? ' (merged into the existing price-change ghost)' : '';
          rows.push(`| ${c.rule} | ${esc(c.description)} | ${q.title} | “${esc(snippet(src.text))}”${merged} |`);
        }
      }
    }
  }
  const quiet = REAL_TRAVELLER.filter((c) => c.quiet)
    .map((c) => `- ${c.rule}: ${c.quiet}.`)
    .join('\n');
  const markdown = [
    '| Rule | Real-traveller check | Fires on | Source wording |',
    '|---|---|---|---|',
    ...rows,
    '',
    `${firing} rule and quote pairs fire. Where a rule stays quiet on some or all of A, B and C, this is why (every rule has unit tests for both the firing and the quiet case):`,
    '',
    quiet,
  ].join('\n');
  return { markdown, firing, unexpected };
}

