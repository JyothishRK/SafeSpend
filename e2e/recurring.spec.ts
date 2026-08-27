import { expect, test } from '@playwright/test'
import { addExpense, completeGuestOnboarding } from './helpers'

test.beforeEach(async ({ page }) => {
  await completeGuestOnboarding(page)
})

test('recurring expense links back to its rule, can be edited and cancelled', async ({ page }) => {
  await addExpense(page, {
    amount: '1200',
    title: 'Netflix',
    category: 'Entertainment',
    recurring: true,
  })

  const today = page.getByRole('region', { name: "Today's expenses" })
  await today.getByText('Netflix').click()
  const details = page.getByRole('dialog', { name: 'Expense' })
  await expect(details).toBeVisible()

  // Regression guard: the founding expense must carry recurringRuleId back
  // to the rule it created, or "Manage recurring" never renders.
  const manageRecurring = details.getByRole('button', { name: 'Manage recurring' })
  await expect(manageRecurring).toBeVisible()

  // Edit the rule's amount
  await manageRecurring.click()
  const manageDialog = page.getByRole('dialog', { name: 'Manage recurring' })
  await expect(manageDialog).toBeVisible()
  await manageDialog.getByLabel('Amount').fill('1500')
  await manageDialog.getByRole('button', { name: 'Save changes' }).click()
  await expect(manageDialog).toBeHidden()

  // The founding expense's details sheet stays open underneath — reopen the
  // manage sheet from it to cancel the rule via its confirm dialog.
  await expect(details).toBeVisible()
  await manageRecurring.click()
  await expect(manageDialog).toBeVisible()
  await manageDialog.getByRole('button', { name: 'Cancel recurring' }).click()

  const cancelConfirm = page.getByRole('dialog', { name: 'Cancel this recurring expense?' })
  await expect(cancelConfirm).toBeVisible()
  await cancelConfirm.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(cancelConfirm).toBeHidden()

  // Rule is gone — "Manage recurring" no longer offered for this expense.
  await expect(manageRecurring).toHaveCount(0)
})
