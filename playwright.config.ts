import { defineConfig, devices } from '@playwright/test';
import { APP_PORT, APP_URL } from './support/app-url';

export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0, // a retry would hide a flaky test; these run against a local chain and should not flake
  reporter: [['list'], ['html', { open: 'never' }], ['allure-playwright', { resultsDir: 'allure-results' }]],
  use: {
    baseURL: APP_URL,
    testIdAttribute: 'data-testid',
    trace: 'retain-on-failure',
  },
  projects: [
    // The main suite: fast, against a mock wallet. `npm test` runs these two.
    { name: 'typescript', testMatch: 'tests/**/*.spec.ts', use: { ...devices['Desktop Chrome'] } },
    { name: 'javascript', testMatch: 'tests-js/**/*.spec.js', use: { ...devices['Desktop Chrome'] } },

    // A small suite against the real MetaMask extension. Slower, and it downloads the
    // extension, so it runs on its own: `npm run test:metamask`.
    {
      name: 'metamask',
      testMatch: 'tests-metamask/**/*.spec.ts',
      timeout: 180_000,
      fullyParallel: false,
      use: { trace: 'off', screenshot: 'off' }, // the browser is started by the wallet fixture, not by Playwright
    },
  ],
  webServer: {
    command: `npx vite preview --config vite.config.mts --port ${APP_PORT}`,
    url: APP_URL,
    reuseExistingServer: !process.env.CI,
  },
});
