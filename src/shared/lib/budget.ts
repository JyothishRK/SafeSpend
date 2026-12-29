import { getDaysInMonth } from 'date-fns'
import { floorAmount, tidy } from '@/shared/lib/amount'
import { isExpenseInMonth, isExpenseOn, remainingDaysInMonth } from '@/shared/lib/dates'
import type { Expense } from '@/types'

export type BudgetStatus = 'no-budget' | 'under' | 'warning' | 'over'

export interface BudgetSummary {
  budget: number
  spentMonth: number
  spentToday: number
  remainingBudget: number
  remainingDays: number
  /**
   * The headline number: budget ÷ days in month. Static for the whole
   * month — it does NOT move as expenses are added.
   */
  dailyLimit: number
  /**
   * Adaptive allowance for today: floor((budget − spent on days before
   * today) ÷ remaining days including today). Unlike `dailyLimit` it shrinks
   * after overspending and grows after underspending. Does not move with
   * today's own spend. Never below 0; 0 when there is no budget.
   */
  safeToday: number
  /** What is still safe to spend today: max(0, safeToday − spentToday). */
  safeLeftToday: number
  /**
   * Net savings accrued from completed days: Σ (dailyLimit − spentThatDay)
   * for every day before today. Surplus days add, overspent days deduct —
   * can go negative. Today joins the sum only once it's over.
   */
  savings: number
  /** 0..1+ share of budget consumed */
  utilization: number
  /** spentSoFar / elapsedDays × daysInMonth */
  projectedSpend: number
  /** budget − projectedSpend, when positive */
  projectedSavings: number
  /** amount over budget, when spent > budget */
  overspent: number
  status: BudgetStatus
}

/**
 * The one implementation of the product's core math. Pure — every screen
 * derives from this so the daily limit and savings are always consistent.
 */
export function getBudgetSummary(
  expenses: Expense[],
  budget: number | undefined,
  now: Date,
  currency = 'INR',
): BudgetSummary {
  const monthExpenses = expenses.filter((e) => isExpenseInMonth(e.occurredAt, now))
  const spentMonth = tidy(monthExpenses.reduce((s, e) => s + e.amount, 0))
  const spentToday = tidy(
    monthExpenses.filter((e) => isExpenseOn(e.occurredAt, now)).reduce((s, e) => s + e.amount, 0),
  )

  const b = budget ?? 0
  const remainingBudget = tidy(b - spentMonth)
  const remainingDays = remainingDaysInMonth(now)
  const dailyLimit = b > 0 ? floorAmount(b / getDaysInMonth(now), currency) : 0

  const completedDays = now.getDate() - 1
  const spentCompletedDays = tidy(spentMonth - spentToday)
  const savings = tidy(dailyLimit * completedDays - spentCompletedDays)
  const safeToday = b > 0 ? Math.max(0, floorAmount((b - spentCompletedDays) / remainingDays, currency)) : 0

  const utilization = b > 0 ? spentMonth / b : 0
  const elapsedDays = now.getDate()
  const projectedSpend =
    elapsedDays > 0 ? Math.round((spentMonth / elapsedDays) * getDaysInMonth(now)) : 0

  let status: BudgetStatus = 'under'
  if (budget === undefined || b <= 0) status = 'no-budget'
  else if (remainingBudget < 0) status = 'over'
  else if (utilization >= 0.8) status = 'warning'

  return {
    budget: b,
    spentMonth,
    spentToday,
    remainingBudget,
    remainingDays,
    dailyLimit,
    safeToday,
    safeLeftToday: Math.max(0, safeToday - spentToday),
    savings,
    utilization,
    projectedSpend,
    projectedSavings: Math.max(0, b - projectedSpend),
    overspent: Math.max(0, -remainingBudget),
    status,
  }
}
