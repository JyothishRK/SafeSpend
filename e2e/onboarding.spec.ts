import { expect, test } from '@playwright/test'

// Deliberately does not use the completeGuestOnboarding helper — this file
// tests that exact flow, step by step.

test.describe('onboarding', () => {
  test('fresh guest visiting / is redirected to /welcome with the guest-mode disclaimer', async ({
    page,
  }) => {
    await page.goto('/')
    await expect(page).toHaveURL(/\/welcome$/)
    await expect(
      page.getByRole('heading', { name: /Know what you can spend/ }),
    ).toBeVisible()
    await expect(
      page.getByText(
        'Guest data stays on this device only — no backup, no password, no sync across devices.',
      ),
    ).toBeVisible()
  })

  test('"Continue as guest" goes to budget setup', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Continue as guest' }).click()
    await expect(page).toHaveURL(/\/setup$/)
    await expect(
      page.getByRole('heading', { name: 'Set your monthly budget' }),
    ).toBeVisible()
  })

  test('"Skip for now" seeds a default budget and lands on the dashboard with no redirect loop', async ({
    page,
  }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Continue as guest' }).click()
    await expect(page).toHaveURL(/\/setup$/)

    await page.getByRole('button', { name: /Skip for now/ }).click()

    // Regression guard: AppLayout redirects to /setup whenever !hasBudget.
    // Skip must seed a budget synchronously so this doesn't bounce back.
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: /Hi, Guest/ })).toBeVisible()

    // Reload to rule out any redirect loop surfacing only after a fresh mount.
    await page.reload()
    await expect(page).toHaveURL(/\/$/)
    await expect(page.getByRole('heading', { name: /Hi, Guest/ })).toBeVisible()
  })
})
