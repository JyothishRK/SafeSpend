import { expect, test } from '@playwright/test'
import { addExpense, completeGuestOnboarding } from './helpers'

test.beforeEach(async ({ page }) => {
  await completeGuestOnboarding(page)
})

test('add, view, edit and delete an expense', async ({ page }) => {
  await addExpense(page, { amount: '500', title: 'Coffee', category: 'Food' })

  const today = page.getByRole('region', { name: "Today's expenses" })
  await expect(today.getByText('Coffee')).toBeVisible()

  const hero = page.getByRole('button', { name: "Today's spending — tap to edit budget" })
  await expect(hero).toContainText('₹500')

  // Open expense details
  await today.getByText('Coffee').click()
  const details = page.getByRole('dialog', { name: 'Expense' })
  await expect(details).toBeVisible()
  await expect(details).toContainText('Coffee')
  await expect(details).toContainText('₹500')

  // Edit
  await details.getByRole('button', { name: 'Edit' }).click()
  const editDialog = page.getByRole('dialog', { name: 'Edit expense' })
  await expect(editDialog).toBeVisible()
  await editDialog.getByLabel('Amount').fill('750')
  await editDialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(editDialog).toBeHidden()

  await expect(hero).toContainText('₹750')
  await expect(today.getByText('Coffee')).toBeVisible()

  // Delete (immediate, with Undo toast)
  await today.getByText('Coffee').click()
  await expect(details).toBeVisible()
  await details.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(details).toBeHidden()
  await expect(today.getByText('Coffee')).toHaveCount(0)

  // Undo brings it back, then delete for good
  await page.getByRole('button', { name: 'Undo', exact: true }).click()
  await expect(today.getByText('Coffee')).toBeVisible()
  await expect(hero).toContainText('₹750')
  await today.getByText('Coffee').click()
  await expect(details).toBeVisible()
  await details.getByRole('button', { name: 'Delete', exact: true }).click()

  await expect(today.getByText('Coffee')).toHaveCount(0)
  await expect(page.getByText('Nothing spent today')).toBeVisible()
})
