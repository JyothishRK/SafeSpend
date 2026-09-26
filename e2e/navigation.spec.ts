import { expect, test, type Page } from '@playwright/test'
import { addExpense, completeGuestOnboarding, navigateApp } from './helpers'

test.beforeEach(async ({ page }) => {
  await completeGuestOnboarding(page)
  await addExpense(page, { amount: '300', title: 'Snacks', category: 'Groceries' })
})

/**
 * Opacity of the page-transition wrapper inside <main>.
 *
 * `toBeVisible()` cannot stand in for this: it ignores opacity, so a page left
 * pinned at the exit animation's end state reads as visible to Playwright while
 * being completely blank to the user.
 */
function transitionOpacity(page: Page) {
  return page.evaluate(() => {
    const frame = document.querySelector('main')?.firstElementChild
    return frame ? getComputedStyle(frame).opacity : null
  })
}

/** Samples across a window well past the 0.32s transition and reports where it came to rest. */
async function restingOpacity(page: Page, ms = 1200) {
  const deadline = Date.now() + ms
  let last: string | null = null
  while (Date.now() < deadline) {
    last = await transitionOpacity(page)
    await page.waitForTimeout(60)
  }
  return last
}

test('coming back to analytics from categories renders a visible page', async ({ page }) => {
  const nav = page.getByRole('navigation', { name: 'Main' })

  for (let i = 0; i < 3; i++) {
    await nav.getByRole('link', { name: 'Analytics' }).click()
    expect(await restingOpacity(page), `analytics, hop ${i}`).toBe('1')

    // Deliberately un-awaited: Categories is reached through Profile, so the
    // second click lands while the first transition is still animating. That
    // interruption is what desynced motion's exit/enter handoff and left the
    // next page pinned at the exit state.
    await nav.getByRole('link', { name: 'Profile' }).click()
    await page.getByRole('button', { name: 'Categories' }).click()
    expect(await restingOpacity(page), `categories, hop ${i}`).toBe('1')
  }

  await nav.getByRole('link', { name: 'Analytics' }).click()
  expect(await restingOpacity(page)).toBe('1')
  await expect(page.getByRole('heading', { name: 'Analytics' })).toBeVisible()
})

test('an exiting page animates out its own content, not the incoming route', async ({ page }) => {
  await navigateApp(page, '/analytics')
  await expect(page.getByRole('heading', { name: 'Analytics' })).toBeVisible()

  // Exit travels to y=-6, enter arrives from y=+8, so a negative offset is
  // unambiguously the outgoing page. It must still read "Analytics": when the
  // frame held a live <Outlet /> it swapped to the incoming route immediately
  // and the exit animation faded out the page that was supposed to appear.
  await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Calendar' }).click()

  const exiting: string[] = []
  const deadline = Date.now() + 1200
  while (Date.now() < deadline) {
    const s = await page.evaluate(() => {
      const frame = document.querySelector('main')?.firstElementChild as HTMLElement | null
      if (!frame) return null
      const m = getComputedStyle(frame).transform.match(/matrix\(([^)]+)\)/)
      return { y: m ? Number(m[1].split(',')[5]) : 0, text: frame.innerText.trim().split('\n')[0] }
    })
    if (s && s.y < -0.5) exiting.push(s.text)
    await page.waitForTimeout(30)
  }

  expect(exiting.length, 'no exit frames sampled').toBeGreaterThan(0)
  expect([...new Set(exiting)]).toEqual(['Analytics'])
})
