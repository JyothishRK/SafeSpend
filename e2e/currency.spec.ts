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

test('the currency can be corrected before the first budget', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Continue as guest' }).click()
  await page.getByLabel('Currency').selectOption('JPY')
  await page.getByRole('button', { name: /Skip for now/ }).click()
  await expect(page.getByRole('main')).toContainText('100,000')
})
