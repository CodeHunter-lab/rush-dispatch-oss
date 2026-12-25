import { defineConfig, devices } from '@playwright/test';
import path from 'path';

/**
 * See https://playwright.dev/docs/test-configuration.
 * 
 * Rush Dispatch Phase 10.7 E2E Browser Testing Configuration
 * - Fully isolated Next.js instance running on port 3001
 * - Explicitly binds DATABASE_URL to test-db/test.db
 * - Never touches or mutates prisma/dev.db
 */
export default defineConfig({
  testDir: './e2e',
  timeout: 60 * 1000,
  expect: {
    timeout: 10 * 1000,
  },
  fullyParallel: false, // Run serially to avoid race conditions on the single test DB
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [
    ['list'],
    ['html', { outputFolder: 'playwright-report', open: 'never' }],
  ],
  use: {
    baseURL: 'http://localhost:3001',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    {
      name: 'Desktop Chrome 1440x900',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'Laptop Chrome 1024x768',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1024, height: 768 },
      },
    },
    {
      name: 'Tablet 768x1024',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 768, height: 1024 },
      },
    },
    {
      name: 'Mobile Pixel 390x844',
      use: {
        ...devices['Pixel 5'],
        viewport: { width: 390, height: 844 },
      },
    },
  ],
  webServer: {
    command: 'npx next dev -p 3001',
    url: 'http://localhost:3001',
    reuseExistingServer: !process.env.CI,
    timeout: 120 * 1000,
    env: {
      DATABASE_URL: 'file:' + path.resolve(__dirname, 'test-db/test.db'),
      PORT: '3001',
      NODE_ENV: 'test',
      AI_PROVIDER: 'mock',
      ROUTING_PROVIDER: 'manual',
      STORAGE_PROVIDER: 'local',
      E2E_TEST_RATE_LIMIT_OVERRIDE: 'true',
    },
  },
});
