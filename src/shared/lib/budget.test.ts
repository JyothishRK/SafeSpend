import { describe, expect, it } from 'vitest'
import { floorToWholeUnit, getBudgetSummary } from '@/shared/lib/budget'
import type { Expense } from '@/types'

let idCounter = 0
function makeExpense(amount: number, occurredAt: string): Expense {
  idCounter += 1
  return {
    id: `e${idCounter}`,
    amount,
    title: 'Test expense',
    categoryId: 'cat-1',
    occurredAt,
    paymentMethod: 'cash',
    isRecurring: false,
    createdAt: occurredAt,
    updatedAt: occurredAt,
  }
}

describe('getBudgetSummary', () => {
  it('returns no-budget status when budget is undefined', () => {
    const now = new Date(2026, 0, 15)
    const summary = getBudgetSummary([], undefined, now)
    expect(summary.status).toBe('no-budget')
    expect(summary.dailyLimit).toBe(0)
    expect(summary.utilization).toBe(0)
    expect(summary.budget).toBe(0)
  })

  it('returns no-budget status when budget is zero', () => {
    const now = new Date(2026, 0, 15)
    const summary = getBudgetSummary([], 0, now)
    expect(summary.status).toBe('no-budget')
  })

  it('computes daily limit as floor(budget / daysInMonth), static regardless of spend', () => {
    const now = new Date(2026, 0, 15) // Jan 2026, 31 days
    const summary = getBudgetSummary([], 3100, now)
    expect(summary.dailyLimit).toBe(100)
  })

  it('computes spentMonth and spentToday, excluding expenses from other months', () => {
    const now = new Date(2026, 0, 15) // Jan 15 2026
    const expenses: Expense[] = [
      makeExpense(50, '2026-01-01T10:00:00'),
      makeExpense(200, '2026-01-02T10:00:00'),
      makeExpense(30, '2026-01-15T08:00:00'), // today
      makeExpense(9999, '2025-12-31T23:00:00'), // previous month, excluded
      makeExpense(9999, '2026-02-01T00:00:00'), // next month, excluded
    ]
    const summary = getBudgetSummary(expenses, 3100, now)
    expect(summary.spentMonth).toBe(280)
    expect(summary.spentToday).toBe(30)
  })

  it('computes remainingBudget, remainingDays, utilization, savings and projections', () => {
    const now = new Date(2026, 0, 15) // Jan 15 2026, dailyLimit = floor(3100/31) = 100
    const expenses: Expense[] = [
      makeExpense(50, '2026-01-01T10:00:00'),
      makeExpense(200, '2026-01-02T10:00:00'),
      makeExpense(30, '2026-01-15T08:00:00'), // today
    ]
    const summary = getBudgetSummary(expenses, 3100, now)

    expect(summary.remainingBudget).toBe(3100 - 280)
    expect(summary.remainingDays).toBe(17) // 31 - 15 + 1
    // savings = dailyLimit * completedDays - (spentMonth - spentToday) = 100*14 - 250
    expect(summary.savings).toBe(1150)
    expect(summary.utilization).toBeCloseTo(280 / 3100)
    // projectedSpend = round(spentMonth / elapsedDays * daysInMonth) = round(280/15*31)
    expect(summary.projectedSpend).toBe(Math.round((280 / 15) * 31))
    expect(summary.projectedSavings).toBe(Math.max(0, 3100 - summary.projectedSpend))
    expect(summary.overspent).toBe(0)
    expect(summary.status).toBe('under')
  })

  it('status is "warning" exactly at 80% utilization', () => {
    const now = new Date(2026, 0, 15)
    const budget = 3100
    const expenses = [makeExpense(0.8 * budget, '2026-01-15T08:00:00')]
    const summary = getBudgetSummary(expenses, budget, now)
    expect(summary.utilization).toBeCloseTo(0.8)
    expect(summary.status).toBe('warning')
  })

  it('status is "under" just below 80% utilization', () => {
    const now = new Date(2026, 0, 15)
    const budget = 3100
    const expenses = [makeExpense(0.8 * budget - 1, '2026-01-15T08:00:00')]
    const summary = getBudgetSummary(expenses, budget, now)
    expect(summary.utilization).toBeLessThan(0.8)
    expect(summary.status).toBe('under')
  })

  it('status is "warning" (not "over") when spend exactly equals budget', () => {
    const now = new Date(2026, 0, 15)
    const budget = 3100
    const expenses = [makeExpense(budget, '2026-01-15T08:00:00')]
    const summary = getBudgetSummary(expenses, budget, now)
    expect(summary.remainingBudget).toBe(0)
    expect(summary.utilization).toBeCloseTo(1)
    expect(summary.status).toBe('warning')
    expect(summary.overspent).toBe(0)
  })

  it('status is "over" once spend exceeds budget by any amount', () => {
    const now = new Date(2026, 0, 15)
    const budget = 3100
    const expenses = [makeExpense(budget + 1, '2026-01-15T08:00:00')]
    const summary = getBudgetSummary(expenses, budget, now)
    expect(summary.remainingBudget).toBe(-1)
    expect(summary.status).toBe('over')
    expect(summary.overspent).toBe(1)
  })

  it('computes overspent as the positive shortfall amount', () => {
    const now = new Date(2026, 0, 15)
    const budget = 3100
    const expenses = [makeExpense(3200, '2026-01-15T08:00:00')]
    const summary = getBudgetSummary(expenses, budget, now)
    expect(summary.overspent).toBe(100)
    expect(summary.status).toBe('over')
  })

  describe('safeToday / safeLeftToday', () => {
    // Jan 15 2026: 31 days, dailyLimit 100, 17 days remaining including today
    const now = new Date(2026, 0, 15)

    it("equals the even split on a normal day and subtracts today's spend", () => {
      // exactly on pace: 14 completed days × 100
      const expenses = [
        makeExpense(1400, '2026-01-05T10:00:00'),
        makeExpense(30, '2026-01-15T08:00:00'),
      ]
      const summary = getBudgetSummary(expenses, 3100, now)
      expect(summary.safeToday).toBe(100)
      expect(summary.safeLeftToday).toBe(70)
      expect(summary.dailyLimit).toBe(100)
    })

    it('drops below dailyLimit after earlier overspending', () => {
      const summary = getBudgetSummary([makeExpense(2250, '2026-01-03T10:00:00')], 3100, now)
      expect(summary.safeToday).toBe(50) // floor((3100 − 2250) / 17)
      expect(summary.safeToday).toBeLessThan(summary.dailyLimit)
    })

    it('rises above dailyLimit after earlier underspending', () => {
      const summary = getBudgetSummary([makeExpense(40, '2026-01-03T10:00:00')], 3100, now)
      expect(summary.safeToday).toBe(180) // floor((3100 − 40) / 17)
      expect(summary.safeToday).toBeGreaterThan(summary.dailyLimit)
    })

    it('gives everything that is left on the last day of the month', () => {
      const last = new Date(2026, 0, 31)
      const expenses = [
        makeExpense(2500, '2026-01-10T10:00:00'),
        makeExpense(100, '2026-01-31T08:00:00'),
      ]
      const summary = getBudgetSummary(expenses, 3100, last)
      expect(summary.safeToday).toBe(600)
      expect(summary.safeLeftToday).toBe(500)
    })

    it('is 0 when earlier days already blew the budget', () => {
      const summary = getBudgetSummary([makeExpense(3500, '2026-01-03T10:00:00')], 3100, now)
      expect(summary.safeToday).toBe(0)
      expect(summary.safeLeftToday).toBe(0)
    })

    it('is 0 without a budget', () => {
      const summary = getBudgetSummary([makeExpense(30, '2026-01-15T08:00:00')], undefined, now)
      expect(summary.safeToday).toBe(0)
      expect(summary.safeLeftToday).toBe(0)
    })

    it('safeLeftToday floors at 0 when today exceeds the allowance, safeToday unmoved', () => {
      const expenses = [
        makeExpense(1400, '2026-01-05T10:00:00'),
        makeExpense(250, '2026-01-15T08:00:00'),
      ]
      const summary = getBudgetSummary(expenses, 3100, now)
      expect(summary.safeToday).toBe(100)
      expect(summary.safeLeftToday).toBe(0)
    })
  })

  describe('hasHistory', () => {
    const now = new Date(2026, 0, 15)

    it('is false for a brand new budget with no expenses at all', () => {
      const summary = getBudgetSummary([], 3100, now)
      expect(summary.hasHistory).toBe(false)
    })

    it('is false when every expense this month is from today', () => {
      const expenses = [makeExpense(30, '2026-01-15T08:00:00')]
      const summary = getBudgetSummary(expenses, 3100, now)
      expect(summary.hasHistory).toBe(false)
    })

    it('is true once an expense exists from a day before today', () => {
      const expenses = [
        makeExpense(100, '2026-01-14T08:00:00'),
        makeExpense(30, '2026-01-15T08:00:00'),
      ]
      const summary = getBudgetSummary(expenses, 3100, now)
      expect(summary.hasHistory).toBe(true)
    })

    it('ignores earlier expenses from a previous month', () => {
      const expenses = [makeExpense(100, '2025-12-20T08:00:00')]
      const summary = getBudgetSummary(expenses, 3100, now)
      expect(summary.hasHistory).toBe(false)
    })
  })
})

describe('floorToWholeUnit', () => {
  it('floors down to the whole major unit, never up', () => {
    // 33.999 → 33, not 34
    expect(floorToWholeUnit(3399.9)).toBe(3300)
    expect(floorToWholeUnit(3300)).toBe(3300)
  })
})
