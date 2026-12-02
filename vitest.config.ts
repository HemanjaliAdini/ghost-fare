import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@ghost-fare/engine': fileURLToPath(new URL('./packages/engine/src/index.ts', import.meta.url)),
      '@ghost-fare/extract': fileURLToPath(new URL('./packages/extract/src/index.ts', import.meta.url)),
    },
  },
  test: {
    include: ['packages/*/test/**/*.test.ts', 'apps/*/test/**/*.test.ts'],
    globals: false,
    environment: 'node',
  },
});
