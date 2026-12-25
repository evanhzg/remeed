import { defineConfig, devices } from '@playwright/test';

// End-to-end tests of the web export on phone screens. Specs are e2e/*.e2e.ts
// (not *.spec.ts, which vitest would pick up).
const CI = !!process.env.CI;
const PORT = Number(process.env.E2E_PORT) || 4317;
// A branch's own preview, built with PREVIEW_BASE and served from its folder (e2e/serve.mjs).
const BASE = (process.env.E2E_BASE ?? '').replace(/\/+$/, '');

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  fullyParallel: true,
  forbidOnly: CI,
  // GitHub's 4-core runners: with 4 workers, tests time out waiting for the page.
  workers: CI ? 2 : undefined,
  retries: CI ? 1 : 0,
  reporter: CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    // Relative paths ("./stock") stay under the app's base path.
    baseURL: `http://localhost:${PORT}${BASE}/`,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    // The service worker would answer behind the tests' request blocking.
    serviceWorkers: 'block',
    trace: 'retain-on-failure',
  },
  // A busy machine can take more than the default 5 s to draw the first page.
  expect: { timeout: 10_000 },
  projects: [
    // WebKit is slow here when several run at once.
    { name: 'iphone', use: { ...devices['iPhone 13'] }, timeout: 60_000 },
    { name: 'android', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    // CI tests the build job's dist/ instead of building again.
    command: process.env.E2E_SKIP_BUILD ? 'node e2e/serve.mjs' : 'npm run build:web && node e2e/serve.mjs',
    url: `http://localhost:${PORT}${BASE}/`,
    reuseExistingServer: !CI,
    timeout: 300_000,
    env: { EXPO_OFFLINE: '1' },
  },
});
