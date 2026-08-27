import { advanceNextRun } from '@/shared/lib/recurring'
import { useDataStore } from '@/shared/stores/useDataStore'

/** Materialize due recurring rules into local expenses (guest + offline). */
export function processDueRecurringRules(): number {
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

    const nextRunAt = advanceNextRun(
      occurredAt,
      rule.frequency,
      rule.interval,
      rule.dayOfMonth,
    ).toISOString()

    useDataStore.setState((s) => ({
      recurringRules: s.recurringRules.map((r) =>
        r.id === rule.id ? { ...r, lastRunAt: expense.occurredAt, nextRunAt, updatedAt: now.toISOString() } : r,
      ),
    }))
    created++
  }
  return created
}
