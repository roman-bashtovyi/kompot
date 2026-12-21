import { defineConfig } from 'vitest/config';

// Separate from vite.config.ts: tests don't need the Preact plugin.
// Integration tests start the real Worker, so they get more time and run one file at a time.
export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
