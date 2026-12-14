import { defineConfig, devices } from '@playwright/test';

const APP_PORT = Number(process.env.APP_PORT ?? 4173);

export default defineConfig({
  testDir: '.',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0, // a retry would hide a flaky test; these run against a local chain and should not flake
  reporter: [['list'], ['html', { open: 'never' }], ['allure-playwright', { resultsDir: 'allure-results' }]],
  use: {
    baseURL: `http://127.0.0.1:${APP_PORT}`,
    testIdAttribute: 'data-testid',
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'typescript', testMatch: 'tests/**/*.spec.ts', use: { ...devices['Desktop Chrome'] } },
    { name: 'javascript', testMatch: 'tests-js/**/*.spec.js', use: { ...devices['Desktop Chrome'] } },
  ],
  webServer: {
    command: `npx vite preview --config vite.config.mts --port ${APP_PORT}`,
    url: `http://127.0.0.1:${APP_PORT}`,
    reuseExistingServer: !process.env.CI,
  },
});
