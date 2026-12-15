import { defineConfig, devices } from '@playwright/test';

/**
 * Sauce Demo page-load timings: run with `npm run perf:pages`.
 * Plan and results: docs/perf-notes.md, sections 3–5.
 *
 * Kept apart from the main suite on purpose. The main playwright.config.ts
 * only looks in ./tests, and CI runs only that config, so nothing here runs
 * in `npx playwright test` or in CI.
 */
export default defineConfig({
  testDir: './perf/page-load',
  outputDir: './perf/results/test-results',
  // One run at a time, in order: runs that compete for CPU or bandwidth skew each other.
  fullyParallel: false,
  workers: 1,
  // A retry would hide a slow or failed run.
  retries: 0,
  // 10 runs per row; the glitch user is slow on purpose.
  timeout: 180_000,
  reporter: [['list'], ['html', { outputFolder: './perf/results/html-report', open: 'never' }]],
  use: {
    baseURL: 'https://www.saucedemo.com',
    testIdAttribute: 'data-test',
    trace: 'off',
  },
  projects: [
    // Its own logins (standard_user and performance_glitch_user), not the main suite's.
    { name: 'perf-setup', testMatch: /auth\.setup\.ts/ },
    // Combines the rows into the table once every row has run.
    { name: 'perf-report', testMatch: /report\.teardown\.ts/ },
    {
      name: 'perf-chromium',
      testMatch: '**/*.perf.ts',
      use: { ...devices['Desktop Chrome'] },
      dependencies: ['perf-setup'],
      teardown: 'perf-report',
    },
  ],
});
