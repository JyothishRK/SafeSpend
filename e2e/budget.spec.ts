import { expect, test } from '@playwright/test'
import { completeGuestOnboarding } from './helpers'

test.beforeEach(async ({ page }) => {
  await completeGuestOnboarding(page)
})

test('tapping the dashboard budget hero opens the Budget sheet pre-filled, and saves changes', async ({
  page,
}) => {
  const hero = page.getByRole('button', { name: "Today's spending — tap to edit budget" })
  await expect(hero).toContainText('₹15,000') // default budget seeded by "Skip for now"

  await hero.click()
  const dialog = page.getByRole('dialog', { name: 'Monthly budget' })
  await expect(dialog).toBeVisible()

  const amountInput = dialog.getByRole('spinbutton')
  await expect(amountInput).toHaveValue('15000')

  await amountInput.fill('20000')
  await dialog.getByRole('button', { name: 'Save budget' }).click()
  await expect(dialog).toBeHidden()

  await expect(hero).toContainText('₹20,000')
})
