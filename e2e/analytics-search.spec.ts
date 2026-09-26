import { expect, test } from '@playwright/test'
import { addExpense, completeGuestOnboarding, navigateApp } from './helpers'

test.beforeEach(async ({ page }) => {
  await completeGuestOnboarding(page)
  await addExpense(page, { amount: '300', title: 'Snacks', category: 'Groceries' })
  await addExpense(page, { amount: '200', title: 'Lunch', category: 'Food' })
})

test('leads with pace and the week comparison, above the fold', async ({ page }) => {
  await navigateApp(page, '/analytics')

  await expect(page.getByText(/pace/i).first()).toBeVisible()
  const weekChart = page.getByRole('heading', { name: 'This week vs last week' })
  await expect(weekChart).toBeVisible()

  // Success criterion: the hero and the week compare both land without scrolling.
  const viewport = page.viewportSize()!
  const box = await weekChart.boundingBox()
  expect(box!.y + box!.height).toBeLessThan(viewport.height)
})

test('clicking a top category row navigates to search filtered by that category', async ({
  page,
}) => {
  await navigateApp(page, '/analytics')

  const categoryRow = page.getByRole('button', { name: /Groceries/ })
  await expect(categoryRow).toBeVisible()
  await categoryRow.click()

  await expect(page).toHaveURL(/\/search\?category=cat-groceries/)
  // The category filter panel auto-opens, pre-applied to the clicked category.
  await expect(page.getByRole('combobox').first()).toHaveValue('cat-groceries')

  await expect(page.getByText('1 expense')).toBeVisible()
  await expect(page.getByText('Snacks')).toBeVisible()
  await expect(page.getByText('Lunch')).toHaveCount(0)
})

test('keeps the old charts behind "More detail", pie drill-down included', async ({ page }) => {
  await navigateApp(page, '/analytics')

  await expect(page.getByRole('heading', { name: 'Daily spending' })).toHaveCount(0)

  await page.getByRole('button', { name: 'More detail' }).click()
  await expect(page.getByRole('heading', { name: 'Daily spending' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '6-month trend' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'By category' })).toBeVisible()

  // The pie's legend rows still drill into search — two rows named "Groceries"
  // now exist (top-3 card + legend), so scope to the pie card.
  const pieCard = page.locator('div').filter({ has: page.getByRole('heading', { name: 'By category' }) }).last()
  await pieCard.getByRole('button', { name: /Groceries/ }).click()
  await expect(page).toHaveURL(/\/search\?category=cat-groceries/)
})
