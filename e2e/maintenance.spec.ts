import { expect, test, type Page } from '@playwright/test'
import { addExpense, completeGuestOnboarding } from './helpers'

/** Answers for the host's status.json, as a build with MAINTENANCE=on would. */
async function maintenance(page: Page, on: boolean) {
  await page.unroute('**/status.json')
  await page.route('**/status.json', (route) => route.fulfill({ json: { maintenance: on } }))
}
const comeBackIntoView = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
const screen = (page: Page) => page.getByRole('heading', { name: "We'll be right back" })

test.describe('maintenance', () => {
  test('is off unless the host says so', async ({ page, request }) => {
    expect(await (await request.get('/status.json')).json()).toEqual({ maintenance: false })
    await page.goto('/')
    await expect(page.getByRole('button', { name: 'Start free' }).first()).toBeVisible()
    await expect(screen(page)).toBeHidden()
  })

  test('a new visitor sees the screen, can start as a guest and log an expense', async ({ page }) => {
    await maintenance(page, true)
    await page.goto('/')
    await expect(screen(page)).toBeVisible()
    await page.getByRole('button', { name: 'Start now as a guest' }).click()
    await expect(page).toHaveURL(/\/setup$/)
    await page.getByRole('button', { name: /Skip for now/ }).click()
    await expect(page.getByText(/doing maintenance/)).toBeVisible()
    await addExpense(page, { amount: '120', title: 'Lunch' })
    await expect(page.getByText('Lunch')).toBeVisible()
  })

  test('someone in the app keeps going, and the message leaves when it is over', async ({ page }) => {
    await completeGuestOnboarding(page)
    await maintenance(page, true)
    await comeBackIntoView(page)
    await expect(page.getByText(/doing maintenance/)).toBeVisible()
    await addExpense(page, { amount: '80', title: 'Tea' })
    await maintenance(page, false)
    await comeBackIntoView(page)
    await expect(page.getByText(/doing maintenance/)).toBeHidden()
    await expect(page.getByText('Tea')).toBeVisible()
  })

  for (const path of ['/login', '/register', '/reset-password?token=abc'])
    test(`${path} opens by itself afterwards, at the same address`, async ({ page }) => {
      await maintenance(page, true)
      await page.goto(path)
      await expect(screen(page)).toBeVisible()
      await maintenance(page, false)
      await comeBackIntoView(page)
      await expect(screen(page)).toBeHidden()
      expect(page.url()).toContain(path)
    })
})
