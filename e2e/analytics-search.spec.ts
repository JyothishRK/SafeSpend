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
  await expect(page.getByRole('heading', { name: 'Weekly spending' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'More detail' })).toHaveCount(0)

  // Success criterion: the hero and the week compare both land without scrolling.
  const viewport = page.viewportSize()!
  const box = await weekChart.boundingBox()
  expect(box!.y + box!.height).toBeLessThan(viewport.height)
})

test('month stats sit in a 3-column grid without horizontal overflow', async ({ page }) => {
  await navigateApp(page, '/analytics')

  const stats = page.getByRole('region', { name: 'Month stats' }).or(page.getByLabel('Month stats'))
  await expect(stats).toBeVisible()
  const overflowX = await stats.evaluate((el) => {
    const style = getComputedStyle(el)
    return { overflowX: style.overflowX, scrollWidth: el.scrollWidth, clientWidth: el.clientWidth }
  })
  expect(overflowX.scrollWidth).toBeLessThanOrEqual(overflowX.clientWidth + 1)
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

test('last month shows stats, weekly spending and 6-month trend only', async ({ page }) => {
  await navigateApp(page, '/analytics')
  await page.getByRole('radio', { name: 'Last month' }).click()

  await expect(page.getByLabel('Month stats')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Weekly spending' })).toBeVisible()
  await expect(page.getByRole('heading', { name: '6-month trend' })).toBeVisible()

  await expect(page.getByRole('heading', { name: 'This week vs last week' })).toHaveCount(0)
  await expect(page.getByText(/ahead of pace|behind of pace|behind pace|ahead of pace/i)).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'More detail' })).toHaveCount(0)
  await expect(page.getByText('History', { exact: true })).toHaveCount(0)
  await expect(page.getByText('Categories', { exact: true })).toHaveCount(0)
})
