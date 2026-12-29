/** Server-side mirror of the frontend's one-true budget math (src/lib/budget.ts). */
import { floorAmount, tidy } from './amount.js'

export function daysInMonth(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate()
}

export function monthKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

export function monthRange(date: Date): { start: Date; end: Date } {
  return {
    start: new Date(date.getFullYear(), date.getMonth(), 1),
    end: new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999),
  }
}

/**
 * What is still safe to spend today, as the app and Claude show it: the month's budget left before today,
 * shared over the days that remain (today included), less what was already spent today.
 * `date` is the day of the month and `days` the days in it. Never negative.
 */
export function safeLeftToday(
  budget: number,
  spentMonth: number,
  spentToday: number,
  date: number,
  days: number,
  currency = '',
): number {
  const before = tidy(spentMonth - spentToday)
  const safeToday = Math.max(0, floorAmount((budget - before) / (days - date + 1), currency))
  return Math.max(0, safeToday - spentToday)
}

export interface BudgetSummary {
  month: string
  budget: number
  spentMonth: number
  spentToday: number
  remainingBudget: number
  remainingDays: number
  /** budget ÷ days in month — static for the whole month */
  dailyLimit: number
  /** net Σ (dailyLimit − spentThatDay) over completed days; can be negative */
  savings: number
  utilization: number
  projectedSpend: number
  status: 'no-budget' | 'under' | 'warning' | 'over'
  /**
   * Whether there's at least one expense from a day before today. Every day
   * with no expenses otherwise counts as a zero-spend day in `savings`,
   * which looks like real savings for a brand new budget with no history.
   */
  hasHistory: boolean
}

export function budgetSummary(
  budget: number | null,
  spentMonth: number,
  spentToday: number,
  now: Date,
  currency = '',
  hasHistory = true,
): BudgetSummary {
  const b = budget ?? 0
  const remainingBudget = tidy(b - spentMonth)
  const remainingDays = daysInMonth(now) - now.getDate() + 1
  const dailyLimit = b > 0 ? floorAmount(b / daysInMonth(now), currency) : 0
  const savings = tidy(dailyLimit * (now.getDate() - 1) - (spentMonth - spentToday))
  const utilization = b > 0 ? spentMonth / b : 0
  const projectedSpend = Math.round((spentMonth / now.getDate()) * daysInMonth(now))

  let status: BudgetSummary['status'] = 'under'
  if (budget === null || b <= 0) status = 'no-budget'
  else if (remainingBudget < 0) status = 'over'
  else if (utilization >= 0.8) status = 'warning'

  return {
    month: monthKey(now),
    budget: b,
    spentMonth,
    spentToday,
    remainingBudget,
    remainingDays,
    dailyLimit,
    savings,
    utilization,
    projectedSpend,
    status,
    hasHistory,
  }
}
