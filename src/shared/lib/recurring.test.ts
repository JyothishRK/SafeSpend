import { describe, expect, it } from 'vitest'
import { advanceNextRun, initialNextRun } from '@/shared/lib/recurring'

function expectDate(
  d: Date,
  y: number,
  m: number,
  day: number,
  h: number,
  min: number,
) {
  expect(d.getFullYear()).toBe(y)
  expect(d.getMonth()).toBe(m)
  expect(d.getDate()).toBe(day)
  expect(d.getHours()).toBe(h)
  expect(d.getMinutes()).toBe(min)
}

describe('advanceNextRun', () => {
  it('daily: adds `interval` days', () => {
    const from = new Date(2026, 0, 15, 9, 0, 0)
    expectDate(advanceNextRun(from, 'daily', 1), 2026, 0, 16, 9, 0)
    expectDate(advanceNextRun(from, 'daily', 3), 2026, 0, 18, 9, 0)
  })

  it('weekly: adds 7 * interval days', () => {
    const from = new Date(2026, 0, 15, 9, 0, 0)
    expectDate(advanceNextRun(from, 'weekly', 1), 2026, 0, 22, 9, 0)
    expectDate(advanceNextRun(from, 'weekly', 2), 2026, 0, 29, 9, 0)
  })

  it('monthly: advances by `interval` months, keeping the same day, when no clamp is needed', () => {
    const from = new Date(2026, 0, 15, 9, 0, 0)
    expectDate(advanceNextRun(from, 'monthly', 1, null), 2026, 1, 15, 9, 0)
  })

  it('monthly: rolls over the year', () => {
    const from = new Date(2025, 11, 15, 9, 0, 0)
    expectDate(advanceNextRun(from, 'monthly', 1, null), 2026, 0, 15, 9, 0)
  })

  it('monthly: clamps an explicit target day-of-month to the target month length, when `from`\'s own day does not overflow', () => {
    // `from` is the 15th, so setMonth() below can't overflow; only the explicit
    // dayOfMonth=31 target needs clamping against February's 28 days.
    const from = new Date(2026, 0, 15, 9, 0, 0)
    expectDate(advanceNextRun(from, 'monthly', 1, 31), 2026, 1, 28, 9, 0)
  })

  it('monthly: clamps correctly across a leap-year February (29th exists)', () => {
    const from = new Date(2024, 0, 29, 9, 0, 0) // Jan 29, 2024 (leap year)
    expectDate(advanceNextRun(from, 'monthly', 1, null), 2024, 1, 29, 9, 0)
  })

  // Regression: `next.setMonth()` used to run while `next` was still on day
  // 29-31, which silently overflowed into the month *after* the intended one
  // whenever the target month was shorter (Jan 31 + 1 month landed on Mar 31,
  // not Feb 28). Fixed by setDate(1) before setMonth().
  it('monthly from day 31 in a non-leap Feb: clamps to Feb 28, does not overflow to March', () => {
    const from = new Date(2026, 0, 31, 9, 0, 0)
    expectDate(advanceNextRun(from, 'monthly', 1, null), 2026, 1, 28, 9, 0)
  })

  it('monthly from day 29 in a non-leap Feb: clamps to Feb 28, does not overflow to March', () => {
    const from = new Date(2025, 0, 29, 9, 0, 0) // 2025 is not a leap year
    expectDate(advanceNextRun(from, 'monthly', 1, null), 2025, 1, 28, 9, 0)
  })
})

describe('initialNextRun', () => {
  it('daily: schedules today at 9am when that has not passed yet', () => {
    const now = new Date(2026, 0, 15, 7, 0, 0)
    expectDate(initialNextRun('daily', 1, null, null, now), 2026, 0, 15, 9, 0)
  })

  it('daily: schedules `interval` days out at 9am once today\'s slot has passed', () => {
    const now = new Date(2026, 0, 15, 14, 0, 0)
    expectDate(initialNextRun('daily', 1, null, null, now), 2026, 0, 16, 9, 0)
    expectDate(initialNextRun('daily', 3, null, null, now), 2026, 0, 18, 9, 0)
  })

  it('weekly: schedules later today at 9am when today is the target day and 9am has not passed', () => {
    const now = new Date(2026, 0, 15, 7, 0, 0) // Thursday
    expectDate(initialNextRun('weekly', 1, 4, null, now), 2026, 0, 15, 9, 0)
  })

  it('weekly: schedules `interval` weeks out when today is the target day but 9am has passed', () => {
    const now = new Date(2026, 0, 15, 14, 0, 0) // Thursday
    expectDate(initialNextRun('weekly', 1, 4, null, now), 2026, 0, 22, 9, 0)
    expectDate(initialNextRun('weekly', 2, 4, null, now), 2026, 0, 29, 9, 0)
  })

  it('weekly: schedules the next occurrence of a target day later in the week', () => {
    const now = new Date(2026, 0, 15, 10, 0, 0) // Thursday -> target Monday
    expectDate(initialNextRun('weekly', 1, 1, null, now), 2026, 0, 19, 9, 0)
  })

  it('weekly: wraps around to next week when the target day already passed this week', () => {
    const now = new Date(2026, 0, 15, 10, 0, 0) // Thursday -> target Wednesday
    expectDate(initialNextRun('weekly', 1, 3, null, now), 2026, 0, 21, 9, 0)
  })

  it('monthly: schedules the target day this month when it has not passed', () => {
    const now = new Date(2026, 0, 10, 9, 0, 0)
    expectDate(initialNextRun('monthly', 1, null, 15, now), 2026, 0, 15, 9, 0)
  })

  it('monthly: schedules the target day next month when this month\'s target already passed', () => {
    const now = new Date(2026, 0, 20, 9, 0, 0)
    expectDate(initialNextRun('monthly', 1, null, 15, now), 2026, 1, 15, 9, 0)
  })

  it('monthly: defaults the target day to `now`\'s day-of-month when none is given', () => {
    const now = new Date(2026, 0, 15, 7, 0, 0)
    expectDate(initialNextRun('monthly', 1, null, null, now), 2026, 0, 15, 9, 0)
  })

  // Regression: `new Date(year, month, target, ...)` used to silently
  // overflow into a later month when `target` didn't exist in `now`'s month,
  // before the `d <= now` clamp branch ever ran. Fixed by clamping `target`
  // against the current month's length up front, and setDate(1) before
  // setMonth() in the advance branch (same root cause as advanceNextRun).
  it('monthly target day-of-month 31, requested while `now` is in February: clamps to Feb 28, does not roll into March', () => {
    const now = new Date(2026, 1, 15, 10, 0, 0) // Feb 15, 2026
    expectDate(initialNextRun('monthly', 1, null, 31, now), 2026, 1, 28, 9, 0)
  })

  it('monthly default target=31 from Jan 31 after 9am: advances to Feb 28, does not overflow to March 31', () => {
    const now = new Date(2026, 0, 31, 10, 0, 0) // Jan 31, 2026, after 9am
    expectDate(initialNextRun('monthly', 1, null, null, now), 2026, 1, 28, 9, 0)
  })
})
