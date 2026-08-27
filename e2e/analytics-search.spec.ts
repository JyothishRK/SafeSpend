import { expect, test } from '@playwright/test'
import { addExpense, completeGuestOnboarding } from './helpers'

test.beforeEach(async ({ page }) => {
  await completeGuestOnboarding(page)
  await addExpense(page, { amount: '300', title: 'Snacks', category: 'Groceries' })
  await addExpense(page, { amount: '200', title: 'Lunch', category: 'Food' })
})

test('clicking a category legend row navigates to search filtered by that category', async ({
  page,
}) => {
  await page.goto('/analytics')

  const legendRow = page.getByRole('button', { name: /Groceries/ })
  await expect(legendRow).toBeVisible()
  await legendRow.click()

  await expect(page).toHaveURL(/\/search\?category=cat-groceries/)
  // The category filter panel auto-opens, pre-applied to the clicked category.
  await expect(page.getByRole('combobox').first()).toHaveValue('cat-groceries')

  await expect(page.getByText('1 expense')).toBeVisible()
  await expect(page.getByText('Snacks')).toBeVisible()
  await expect(page.getByText('Lunch')).toHaveCount(0)
})
