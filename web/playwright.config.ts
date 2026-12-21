import { defineConfig, devices } from '@playwright/test'
import { E2E, RELAY_DIR } from './e2e/env'

// End-to-end tests run the real stack: PostgreSQL (compagnon_e2e) + the relay (FastAPI)
// serving the built page, plus scripts/fake_box.py standing in for the Raspberry Pi.
// Run with `npm run test:e2e` (builds the page first).
export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 7_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  globalSetup: './e2e/global-setup.ts',
  use: {
    baseURL: E2E.baseURL,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, grep: /@desktop/ },
  ],
  webServer: {
    command: `uv run uvicorn app.main:app --port ${E2E.port}`,
    cwd: RELAY_DIR,
    url: `${E2E.baseURL}/api/health`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      RELAY_DATABASE_URL: E2E.databaseUrl,
      RELAY_WEB_DIST: `${process.cwd()}/dist`,
      RELAY_CORS_ORIGINS: `["${E2E.baseURL}"]`,
    },
  },
})
