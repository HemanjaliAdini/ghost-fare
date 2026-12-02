/**
 * Pure parsers for the "Built with Kiro" facts. The vite config reads the two
 * generated files at build time and injects the results; nothing is hardcoded.
 */

export interface TestSummary {
  passed: number;
  files: number;
}

export interface GoldenSummary {
  found: number;
  expected: number;
}

/** Reads docs/test-summary.json text. Null when it is missing or malformed. */
export function parseTestSummary(text: string): TestSummary | null {
  try {
    const j = JSON.parse(text) as { passed?: unknown; files?: unknown };
    const ok = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n > 0;
    return ok(j.passed) && ok(j.files) ? { passed: j.passed, files: j.files } : null;
  } catch {
    return null;
  }
}

/** Reads "Found 31 of 31 expected ghost checks." from docs/golden-report.md. */
export function parseGoldenReport(markdown: string): GoldenSummary | null {
  const m = /Found (\d+) of (\d+) expected ghost checks/.exec(markdown);
  if (!m) return null;
  const found = Number(m[1]);
  const expected = Number(m[2]);
  return expected > 0 && found <= expected ? { found, expected } : null;
}
