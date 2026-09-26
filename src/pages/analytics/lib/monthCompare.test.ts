import { describe, expect, it } from 'vitest'
import {
  spendChangeVsPreviousMonth,
  spendThroughDayOfMonth,
} from '@/pages/analytics/lib/monthCompare'

const spend = (amount: number, occurredAt: string) => ({ amount, occurredAt })

describe('spendThroughDayOfMonth', () => {
  it('sums only the reference month, up to and including the given day', () => {
    const expenses = [
      spend(100, '2026-09-01T09:00:00'),
      spend(200, '2026-09-15T09:00:00'),
      spend(400, '2026-09-16T09:00:00'), // past the cutoff
      spend(800, '2026-08-15T09:00:00'), // other month
    ]
    expect(spendThroughDayOfMonth(expenses, new Date(2026, 8, 15), 15)).toBe(300)
  })

  it('clamps the cutoff to the length of a shorter month', () => {
    const expenses = [spend(500, '2026-02-28T09:00:00')]
    expect(spendThroughDayOfMonth(expenses, new Date(2026, 1, 1), 31)).toBe(500)
  })

  it('returns 0 when the month has no spend', () => {
    expect(spendThroughDayOfMonth([], new Date(2026, 8, 15), 15)).toBe(0)
  })
})

describe('spendChangeVsPreviousMonth', () => {
  it('is positive when the reference month is spending more', () => {
    const expenses = [spend(150, '2026-09-10T09:00:00'), spend(100, '2026-08-10T09:00:00')]
    expect(spendChangeVsPreviousMonth(expenses, new Date(2026, 8, 10), 10)).toBeCloseTo(50)
  })

  it('is negative when the reference month is spending less', () => {
    const expenses = [spend(75, '2026-09-10T09:00:00'), spend(100, '2026-08-10T09:00:00')]
    expect(spendChangeVsPreviousMonth(expenses, new Date(2026, 8, 10), 10)).toBeCloseTo(-25)
  })

  it('compares to the same stretch of last month, not the whole month', () => {
    const expenses = [
      spend(100, '2026-09-10T09:00:00'),
      spend(100, '2026-08-10T09:00:00'),
      spend(9999, '2026-08-25T09:00:00'), // after the cutoff, must not count
    ]
    expect(spendChangeVsPreviousMonth(expenses, new Date(2026, 8, 10), 10)).toBeCloseTo(0)
  })

  it('is undefined without a baseline to divide by', () => {
    const expenses = [spend(100, '2026-09-10T09:00:00')]
    expect(spendChangeVsPreviousMonth(expenses, new Date(2026, 8, 10), 10)).toBeUndefined()
  })

  it('clamps the cutoff when the previous month is shorter', () => {
    const expenses = [spend(100, '2026-03-31T09:00:00'), spend(100, '2026-02-28T09:00:00')]
    expect(spendChangeVsPreviousMonth(expenses, new Date(2026, 2, 31), 31)).toBeCloseTo(0)
  })
})
