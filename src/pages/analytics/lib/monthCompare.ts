import { getDaysInMonth, parseISO, subMonths } from 'date-fns'
import { localMonthKey, monthKey } from '@/shared/lib/dates'

/**
 * Spend inside `month`'s calendar month, up to and including day-of-month
 * `throughDay`. Clamped to the month's length so comparing a 31st against
 * February doesn't silently drop days.
 */
export function spendThroughDayOfMonth(
  expenses: { amount: number; occurredAt: string }[],
  month: Date,
  throughDay: number,
): number {
  const key = monthKey(month)
  const limit = Math.min(throughDay, getDaysInMonth(month))
  return expenses
    .filter((e) => localMonthKey(e.occurredAt) === key && parseISO(e.occurredAt).getDate() <= limit)
    .reduce((s, e) => s + e.amount, 0)
}

/**
 * Signed percent change in spend for `refDate`'s month versus the month
 * before it, both measured to the same day-of-month. Positive means spending
 * more than last month. Undefined when last month has no baseline to divide by.
 */
export function spendChangeVsPreviousMonth(
  expenses: { amount: number; occurredAt: string }[],
  refDate: Date,
  throughDay: number,
): number | undefined {
  const current = spendThroughDayOfMonth(expenses, refDate, throughDay)
  const previous = spendThroughDayOfMonth(expenses, subMonths(refDate, 1), throughDay)
  if (previous <= 0) return undefined
  return ((current - previous) / previous) * 100
}
