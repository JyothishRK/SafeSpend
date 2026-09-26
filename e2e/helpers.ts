import { expect, type Page } from '@playwright/test'

/**
 * Completes guest onboarding via the real UI flow: Welcome -> "Continue as
 * guest" -> /setup -> "Skip for now" (seeds the default ₹15,000 budget) ->
 * dashboard. Mirrors the exact path a fresh visitor takes, so it also acts
 * as a standing regression check for the AppLayout `!hasBudget` redirect
 * guard (skip must not bounce back to /setup).
 */
export async function completeGuestOnboarding(page: Page) {
  await page.goto('/')
  await expect(page).toHaveURL(/\/welcome$/)
  await page.getByRole('button', { name: 'Continue as guest' }).click()
  await expect(page).toHaveURL(/\/setup$/)
  await page.getByRole('button', { name: /Skip for now/ }).click()
  await expect(page).toHaveURL(/\/$/)
}

/**
 * In-app navigation via the bottom nav / Profile rows.
 *
 * Prefer this over `page.goto('/…')` for authenticated shell routes: many
 * hosts (including Render Static without rewrite) return a hard 404 for deep
 * links even though client-side routing works after `/` loads.
 */
export async function navigateApp(
  page: Page,
  path: '/' | '/analytics' | '/profile' | '/calendar' | '/categories',
) {
  const nav = page.getByRole('navigation', { name: 'Main' })

  if (path === '/categories') {
    await nav.getByRole('link', { name: 'Profile' }).click()
    await expect(page).toHaveURL(/\/profile$/)
    await page.getByRole('button', { name: 'Categories' }).click()
    await expect(page).toHaveURL(/\/categories$/)
    return
  }

  const label =
    path === '/' ? 'Today' : path === '/analytics' ? 'Analytics' : path === '/profile' ? 'Profile' : 'Calendar'
  await nav.getByRole('link', { name: label }).click()
  if (path === '/') await expect(page).toHaveURL(/\/$/)
  else await expect(page).toHaveURL(new RegExp(`${path}$`))
}

interface AddExpenseOptions {
  amount: string
  title: string
  /** Must match a default category name exactly, e.g. "Food", "Groceries". */
  category?: string
  recurring?: boolean
}

/** Opens the Add expense sheet via the FAB, fills it in, and submits. */
export async function addExpense(
  page: Page,
  { amount, title, category = 'Food', recurring = false }: AddExpenseOptions,
) {
  await page.getByRole('button', { name: 'Add expense', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Add expense' })
  await expect(dialog).toBeVisible()

  await dialog.getByLabel('Amount').fill(amount)
  await dialog.getByRole('button', { name: category, exact: true }).click()
  await dialog.getByLabel('Title').fill(title)

  if (recurring) {
    await dialog.getByRole('button', { name: 'More details' }).click()
    await dialog.getByLabel('Recurring').click()
  }

  await dialog.getByRole('button', { name: 'Add expense', exact: true }).click()
  await expect(dialog).toBeHidden()
}
