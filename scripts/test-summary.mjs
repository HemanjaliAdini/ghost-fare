/**
 * Runs the whole test suite with the vitest JSON reporter and writes
 * docs/test-summary.json ({ passed, files }). Exits non-zero if any test fails.
 * Usage: npm run test:summary
 */
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const dir = mkdtempSync(join(tmpdir(), 'gf-vitest-'));
const out = join(dir, 'report.json');
try {
  const run = spawnSync('npx', ['vitest', 'run', '--reporter=json', `--outputFile=${out}`], { stdio: ['ignore', 'ignore', 'inherit'] });
  const r = JSON.parse(readFileSync(out, 'utf8'));
  const summary = { passed: r.numPassedTests, files: r.testResults.length };
  if (!r.success || run.status !== 0) {
    console.error(`tests failed: ${r.numFailedTests} failing; docs/test-summary.json not updated`);
    process.exitCode = 1;
  } else {
    writeFileSync('docs/test-summary.json', JSON.stringify(summary, null, 2) + '\n');
    console.log(`wrote docs/test-summary.json: ${summary.passed} tests in ${summary.files} files`);
  }
} finally {
  rmSync(dir, { recursive: true, force: true });
}
