import { expect, test } from '@playwright/test'
import { completeGuestOnboarding } from './helpers'

test.beforeEach(async ({ page }) => {
  await completeGuestOnboarding(page)
})

test('dismissing a dirty add-expense form asks for confirmation instead of discarding silently', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Add expense', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Add expense' })
  await expect(dialog).toBeVisible()

  await dialog.getByLabel('Amount').fill('499')

  // Header X button attempts to close a dirty form.
  await dialog.getByRole('button', { name: 'Close' }).click()

  // Confirmation dialog appears; Radix marks the form sheet underneath
  // aria-hidden while it's open (correct a11y behavior for stacked dialogs),
  // so it drops out of the accessibility tree without actually closing —
  // the real proof it's still open is that "Discard" is what closes it, next.
  const confirm = page.getByRole('dialog', { name: 'Discard this expense?' })
  await expect(confirm).toBeVisible()

  await confirm.getByRole('button', { name: 'Discard' }).click()
  await expect(dialog).toBeHidden()
})

test('dismissing an untouched (clean) add-expense form closes immediately, no confirmation', async ({
  page,
}) => {
  await page.getByRole('button', { name: 'Add expense', exact: true }).click()
  const dialog = page.getByRole('dialog', { name: 'Add expense' })
  await expect(dialog).toBeVisible()

  await dialog.getByRole('button', { name: 'Close' }).click()

  await expect(page.getByRole('dialog', { name: 'Discard this expense?' })).toHaveCount(0)
  await expect(dialog).toBeHidden()
})
