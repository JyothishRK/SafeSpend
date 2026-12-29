import { advanceNextRun } from '@/shared/lib/recurring'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'

/** Materialize due recurring rules into local expenses, for guests only. */
export function processDueRecurringRules(): number {
  // Accounts get their rules materialized by the server job — running here too
  // would double-post every occurrence on each device. That includes a signed-out
  // device: it keeps the account's rules, and what it adds is synced at the next sign-in.
  if (useAuthStore.getState().mode !== 'guest') return 0

  const { recurringRules, addExpense } = useDataStore.getState()
  const now = new Date()
  let created = 0

  for (const rule of recurringRules) {
    if (!rule.active || new Date(rule.nextRunAt) > now) continue

    const occurredAt = new Date(rule.nextRunAt)
    const expense = addExpense({
      amount: rule.amount,
      title: rule.title,
      note: rule.note,
      categoryId: rule.categoryId,
      occurredAt: occurredAt.toISOString(),
      paymentMethod: rule.paymentMethod,
      merchant: rule.merchant,
      isRecurring: true,
      recurringRuleId: rule.id,
    })

    const dayOfMonth =
      rule.dayOfMonth ?? (rule.frequency === 'monthly' ? occurredAt.getDate() : undefined)
    const nextRunAt = advanceNextRun(
      occurredAt,
      rule.frequency,
      rule.interval,
      dayOfMonth,
    ).toISOString()

    useDataStore.setState((s) => ({
      recurringRules: s.recurringRules.map((r) =>
        r.id === rule.id ? { ...r, dayOfMonth, lastRunAt: expense.occurredAt, nextRunAt, updatedAt: now.toISOString() } : r,
      ),
    }))
    created++
  }
  return created
}
