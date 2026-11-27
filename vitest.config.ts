import { defineConfig } from 'vitest/config';

/**
 * The engine and the judge are pure TypeScript, so tests run in Node with no
 * DOM and no browser plugins. Keeping them off vite.config.ts also avoids
 * booting React/Tailwind — and the dev-only /api/scan middleware — per run.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
  },
});
