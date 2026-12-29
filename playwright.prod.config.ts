import { defineConfig, devices } from '@playwright/test'

/** One-off config for hitting a deployed URL (no local webServer). */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  reporter: [['list'], ['html', { open: 'never' }]],
  timeout: 60_000,
  expect: { timeout: 15_000 },
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? 'https://safespend-1.onrender.com',
    // The app takes its currency from the time zone, and the tests read rupees.
    timezoneId: 'Asia/Kolkata',
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // Render free tier cold start
    navigationTimeout: 90_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
