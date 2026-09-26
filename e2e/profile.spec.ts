import { expect, test } from '@playwright/test'
import { completeGuestOnboarding, navigateApp } from './helpers'

test.beforeEach(async ({ page }) => {
  await completeGuestOnboarding(page)
  await navigateApp(page, '/profile')
})

test('guest name edit shows an inline error for empty input and saves a valid name', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Guest' }).click()
  const nameInput = page.getByLabel('Your name')
  await expect(nameInput).toBeVisible()

  await nameInput.fill('')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText("Name can't be empty")).toBeVisible()

  await nameInput.fill('Jyothish')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Jyothish' })).toBeVisible()
})

test('reset all data requires typing DELETE verbatim (case-sensitive) before the confirm button enables', async ({
  page,
}) => {
  await page.getByRole('button', { name: /Reset all data/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Reset all data?' })
  await expect(dialog).toBeVisible()

  const confirmBtn = dialog.getByRole('button', { name: 'Reset everything' })
  await expect(confirmBtn).toBeDisabled()

  const confirmInput = dialog.getByLabel('Type DELETE to confirm')
  await confirmInput.fill('delete')
  await expect(confirmBtn).toBeDisabled() // lowercase must NOT enable it

  await confirmInput.fill('DELETE')
  await expect(confirmBtn).toBeEnabled()

  await confirmBtn.click()
  await expect(page).toHaveURL(/\/setup$/)
})
