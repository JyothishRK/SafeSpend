import { expect, test } from '@playwright/test'

/**
 * Session persistence across reload requires a live API (refresh cookie +
 * restoreSession). Local Playwright runs are guest-only by default.
 *
 * Enable with either:
 *   VITE_API_URL=http://localhost:4000 npx playwright test e2e/session-persist.spec.ts
 *   SESSION_PERSIST_E2E=1 npx playwright test e2e/session-persist.spec.ts
 *
 * When skipped: unit coverage lives in client.restoreSession.test.ts.
 */
const apiAvailable = Boolean(process.env.VITE_API_URL || process.env.SESSION_PERSIST_E2E)

test.describe('session persist (API)', () => {
  test.skip(!apiAvailable, 'Requires VITE_API_URL or SESSION_PERSIST_E2E — local e2e is guest-only')

  test('login → hard reload → still authenticated (no session-expired toast)', async ({
    page,
  }) => {
    const email = `persist-${Date.now()}@example.com`
    const password = 'password123'

    await page.goto('/register')
    await page.getByLabel('Name', { exact: true }).fill('Persist User')
    await page.getByLabel('Email', { exact: true }).fill(email)
    await page.getByLabel('Password', { exact: true }).fill(password)
    await page.getByLabel('Confirm password', { exact: true }).fill(password)
    await page.getByRole('button', { name: /Create account/i }).click()

    // Land in the app shell (budget setup or dashboard) — not back at auth.
    await expect(page).not.toHaveURL(/\/(login|register|welcome)$/)

    await page.reload()
    await expect(page).not.toHaveURL(/\/(login|register|welcome)$/)
    await expect(page.getByText(/session expired/i)).toHaveCount(0)
  })
})
