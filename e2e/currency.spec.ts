import { expect, test } from '@playwright/test'
import { completeGuestOnboarding, navigateApp } from './helpers'

test.describe('in New York', () => {
  test.use({ timezoneId: 'America/New_York', locale: 'en-US' })

  test('starts in dollars, and another currency can be chosen', async ({ page }) => {
    await completeGuestOnboarding(page)
    await expect(page.getByRole('main')).toContainText('$1,000')
    await navigateApp(page, '/profile')
    await page.getByLabel('Currency').selectOption('CHF')
    await navigateApp(page, '/')
    await expect(page.getByRole('main')).toContainText(/CHF\s1,000/)
    await page.reload()
    await expect(page.getByRole('main')).toContainText(/CHF\s1,000/)
  })
})

test('the detected currency stays when the device moves', async ({ browser }) => {
  const home = await browser.newContext({ timezoneId: 'America/New_York', locale: 'en-US' })
  const page = await home.newPage()
  await completeGuestOnboarding(page)
  await expect(page.getByRole('main')).toContainText('$1,000')
  const away = await browser.newContext({ timezoneId: 'Europe/London', locale: 'en-US', storageState: await home.storageState() })
  const there = await away.newPage()
  await there.goto('/')
  await expect(there.getByRole('main')).toContainText('$1,000')
  await Promise.all([home.close(), away.close()])
})

test('the currency can be corrected before the first budget', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Start free' }).first().click()
  await page.getByLabel('Currency').selectOption('JPY')
  await page.getByRole('button', { name: /Skip for now/ }).click()
  await expect(page.getByRole('main')).toContainText('100,000')
})
