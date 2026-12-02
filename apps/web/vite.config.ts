import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import { existsSync, readFileSync } from 'node:fs';
import { parseGoldenReport, parseTestSummary } from './src/lib/facts.js';

const r = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

/** Reads a generated docs file; null when it does not exist, so that fact is omitted. */
function readDoc<T>(name: string, parse: (text: string) => T | null): T | null {
  const file = r(`../../docs/${name}`);
  return existsSync(file) ? parse(readFileSync(file, 'utf8')) : null;
}

export default defineConfig({
  define: {
    __TEST_SUMMARY__: JSON.stringify(readDoc('test-summary.json', parseTestSummary)),
    __GOLDEN_SUMMARY__: JSON.stringify(readDoc('golden-report.md', parseGoldenReport)),
  },
  resolve: {
    alias: {
      '@ghost-fare/engine': r('../../packages/engine/src/index.ts'),
      '@fixtures': r('../../fixtures'),
    },
  },
  server: { fs: { allow: [r('../..')] } },
  build: { chunkSizeWarningLimit: 900 },
});
