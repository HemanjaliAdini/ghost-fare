import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const r = (p: string): string => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@ghost-fare/engine': r('../../packages/engine/src/index.ts'),
      '@fixtures': r('../../fixtures'),
    },
  },
  server: { fs: { allow: [r('../..')] } },
  build: { chunkSizeWarningLimit: 900 },
});
