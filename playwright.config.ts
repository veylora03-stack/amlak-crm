import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E Configuration for CRM v1.1
 * - Runs on production build
 * - Desktop + Mobile projects
 * - Screenshot on failure
 * - Trace on failure
 * - Video only on retry
 */
export default defineConfig({
  // Test directory
  testDir: './tests/e2e',

  // Test patterns
  testMatch: '**/*.spec.ts',

  // Full timeout per test (E2E tests can be slow)
  timeout: 60_000,

  // Expect timeout
  expect: {
    timeout: 10_000,
  },

  // Full timeout for the entire test run
  globalTimeout: 600_000,

  // Fail build on CI if you accidentally left test.only
  forbidOnly: !!process.env.CI,

  // Retry failed tests once on CI
  retries: process.env.CI ? 1 : 0,

  // Parallel execution
  workers: process.env.CI ? 1 : 2,

  // Reporter
  reporter: [
    ['list'],
    ['html', { outputFolder: 'tests/e2e-report', open: 'never' }],
    ['json', { outputFile: 'tests/e2e-results.json' }],
  ],

  // Shared settings for all projects
  use: {
    // Base URL — production build
    baseURL: 'http://localhost:3000',

    // Collect trace on failure (first retry)
    trace: 'on-first-retry',

    // Screenshot on failure
    screenshot: 'only-on-failure',

    // Video only on retry (saves disk)
    video: 'on-first-retry',

    // Action timeout
    actionTimeout: 15_000,

    // Navigation timeout
    navigationTimeout: 30_000,

    // Locale and timezone matching the app (Persian)
    locale: 'fa-IR',
    timezoneId: 'Asia/Tehran',
  },

  // Projects
  projects: [
    {
      name: 'desktop-chrome',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'mobile-chrome',
      use: {
        // Mobile Chrome emulation (Pixel 5 viewport) — avoids WebKit dependency
        viewport: { width: 393, height: 851 },
        userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 5) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36',
        hasTouch: true,
        isMobile: true,
        deviceScaleFactor: 2.625,
      },
    },
  ],

  // Web server — start production build with E2E_TEST=true to skip rate limiting
  // Production behavior is unchanged (5/15min auth, 300/1min general) — the E2E_TEST
  // flag is only set for the test server process started by Playwright
  webServer: {
    command: 'E2E_TEST=true npm run start',
    port: 3000,
    timeout: 120_000,
    reuseExistingServer: !process.env.CI,
  },
});
