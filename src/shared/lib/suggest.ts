import type { Expense, PaymentMethod } from '@/types'

export interface ExpenseSuggestion {
  title: string
  categoryId: string
  paymentMethod: PaymentMethod
  merchant?: string
  /** Minor units, taken from the most recent expense with this title. */
  amount: number
  count: number
  /** ISO datetime of the most recent expense with this title. */
  lastUsedAt: string
}

const FREQUENT_WINDOW_MS = 60 * 24 * 60 * 60 * 1000

/**
 * Distinct past entries grouped by case-insensitive trimmed title.
 * With a query: prefix matches first, then count, then recency (all history).
 * Without: the most used titles of the last 60 days, ties by recency.
 */
export function suggestExpenses(
  expenses: Expense[],
  query: string,
  limit = 5,
  now = new Date(),
): ExpenseSuggestion[] {
  const q = query.trim().toLowerCase()
  const cutoff = now.getTime() - FREQUENT_WINDOW_MS
  const groups = new Map<string, ExpenseSuggestion>()

  for (const e of expenses) {
    const title = e.title.trim()
    const key = title.toLowerCase()
    if (!key) continue
    if (q ? !key.includes(q) : new Date(e.occurredAt).getTime() < cutoff) continue
    const g = groups.get(key)
    if (!g) {
      groups.set(key, {
        title,
        categoryId: e.categoryId,
        paymentMethod: e.paymentMethod,
        merchant: e.merchant,
        amount: e.amount,
        count: 1,
        lastUsedAt: e.occurredAt,
      })
    } else if (e.occurredAt > g.lastUsedAt) {
      // ISO strings from toISOString() sort chronologically.
      groups.set(key, {
        title,
        categoryId: e.categoryId,
        paymentMethod: e.paymentMethod,
        merchant: e.merchant,
        amount: e.amount,
        count: g.count + 1,
        lastUsedAt: e.occurredAt,
      })
    } else {
      g.count += 1
    }
  }

  const prefix = (s: ExpenseSuggestion) => (q && s.title.toLowerCase().startsWith(q) ? 0 : 1)
  return [...groups.values()]
    .sort(
      (a, b) =>
        prefix(a) - prefix(b) || b.count - a.count || b.lastUsedAt.localeCompare(a.lastUsedAt),
    )
    .slice(0, limit)
}
