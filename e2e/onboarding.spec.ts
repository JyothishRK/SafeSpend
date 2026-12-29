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
      page.getByRole('heading', { name: /Know what’s safe to spend today/ }),
    ).toBeVisible()
    await expect(
      page.getByText('your entries stay on this device, without a backup'),
    ).toBeVisible()
  })

  test('"Start free" goes to budget setup', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Start free' }).first().click()
    await expect(page).toHaveURL(/\/setup$/)
    await expect(
      page.getByRole('heading', { name: 'Set your monthly budget' }),
    ).toBeVisible()
  })

  test('"Skip for now" seeds a default budget and lands on the dashboard with no redirect loop', async ({
    page,
  }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Start free' }).first().click()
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

test.describe('landing page', () => {
  test('loads everything from its own address, also with the video playing', async ({ page, baseURL }) => {
    const elsewhere: string[] = []
    page.on('request', (r) => {
      const url = new URL(r.url())
      if (/^https?:$/.test(url.protocol) && url.origin !== new URL(baseURL!).origin) elsewhere.push(r.url())
    })
    await page.goto('/')
    await page.getByRole('button', { name: /Play the video/ }).click()
    await expect(page.getByRole('button', { name: /Play the video/ })).toBeHidden()
    for (const img of await page.locator('img').all()) {
      await img.scrollIntoViewIfNeeded()
      await expect.poll(() => img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0)
    }
    expect(elsewhere).toEqual([])
  })

  for (const width of [320, 390, 768, 1440]) {
    test(`fits a ${width} px wide screen`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 })
      await page.goto('/')
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
      // The root clips what runs over, so look at each element that holds text or a control.
      const over = await page.evaluate(() =>
        [...document.querySelectorAll('h1,h2,h3,p,a,button,input,dd,dt,li,code,video')]
          .filter((e) => {
            const r = e.getBoundingClientRect()
            return r.width > 1 && (r.right > innerWidth + 0.5 || r.left < -0.5)
          })
          .map((e) => e.textContent?.slice(0, 40)),
      )
      expect(over).toEqual([])
    })
  }

  test('the last "Start free" opens the budget step at its top', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Start free' }).last().click()
    await expect(page.getByRole('heading', { name: 'Set your monthly budget' })).toBeInViewport()
  })
})
