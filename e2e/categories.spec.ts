import { expect, test } from '@playwright/test'
import { completeGuestOnboarding, navigateApp } from './helpers'

test.beforeEach(async ({ page }) => {
  await completeGuestOnboarding(page)
  await navigateApp(page, '/categories')
})

test('create a new category with a name, color and icon', async ({ page }) => {
  await expect(page.getByRole('heading', { level: 1, name: 'Categories' })).toBeVisible()
  await expect(page.getByText('Food')).toBeVisible()

  await page.getByRole('button', { name: 'New' }).click()
  const dialog = page.getByRole('dialog', { name: 'New category' })
  await expect(dialog).toBeVisible()

  await dialog.getByLabel('Name *').fill('Pets')
  await dialog.getByRole('button', { name: 'blue', exact: true }).click()

  await dialog.getByPlaceholder('Search icons…').fill('gift')
  await dialog.getByRole('button', { name: 'gift', exact: true }).click()

  await dialog.getByRole('button', { name: 'Create category' }).click()
  await expect(dialog).toBeHidden()

  await expect(page.getByText('Pets')).toBeVisible()
})
