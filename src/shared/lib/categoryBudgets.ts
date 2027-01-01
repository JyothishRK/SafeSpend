import { tidy } from '@/shared/lib/amount'
import { isExpenseInMonth } from '@/shared/lib/dates'
import type { Expense } from '@/types'

export const CATEGORY_BUDGET_WARNING_RATIO = 0.8

export interface CategoryBudgetProgress {
  /** Minor units spent in the category during the reference month. */
  spent: number
  /** Monthly limit in minor units. */
  limit: number
  /** spent / limit, uncapped. */
  ratio: number
  status: 'under' | 'warning' | 'over'
}

/** Progress for every category that has a limit, for `ref`'s local calendar month. */
export function getCategoryBudgets(
  expenses: Pick<Expense, 'amount' | 'categoryId' | 'occurredAt'>[],
  categoryBudgets: Record<string, number> | undefined,
  ref: Date,
): Record<string, CategoryBudgetProgress> {
  const out: Record<string, CategoryBudgetProgress> = {}
  for (const [id, limit] of Object.entries(categoryBudgets ?? {})) {
    if (!(limit > 0)) continue
    out[id] = { spent: 0, limit, ratio: 0, status: 'under' }
  }
  for (const e of expenses) {
    const b = out[e.categoryId]
    if (b && isExpenseInMonth(e.occurredAt, ref)) b.spent = tidy(b.spent + e.amount)
  }
  for (const b of Object.values(out)) {
    b.ratio = b.spent / b.limit
    b.status = b.spent > b.limit ? 'over' : b.ratio >= CATEGORY_BUDGET_WARNING_RATIO ? 'warning' : 'under'
  }
  return out
}
