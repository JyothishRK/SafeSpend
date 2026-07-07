import { CategoryIcon } from '@/components/shared/CategoryIcon'
import { timeLabel } from '@/lib/dates'
import { formatMoney } from '@/lib/money'
import { useDataStore } from '@/stores/useDataStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useUiStore } from '@/stores/useUiStore'
import type { Expense } from '@/types'

interface ExpenseCardProps {
  expense: Expense
  /** show time (default) or date context where the list spans days */
  meta?: string
}

export function ExpenseCard({ expense, meta }: ExpenseCardProps) {
  const category = useDataStore((s) => s.categories.find((c) => c.id === expense.categoryId))
  const currency = useSettingsStore((s) => s.currency)
  const openDetails = useUiStore((s) => s.openDetails)

  return (
    <button
      onClick={() => openDetails(expense.id)}
      className="flex w-full animate-fade-in items-center gap-3 rounded-card border border-border/60 bg-card p-3.5 text-left shadow-soft transition-transform active:scale-[0.99]"
    >
      <CategoryIcon category={category} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] font-medium">{expense.title}</span>
        <span className="block truncate text-[12px] text-muted-foreground">
          {category?.name ?? 'Others'}
          {expense.note ? ` · ${expense.note}` : ''}
        </span>
      </span>
      <span className="text-right">
        <span className="tnum block text-[15px] font-semibold">
          {formatMoney(expense.amount, currency)}
        </span>
        <span className="block text-[11px] text-muted-foreground">
          {meta ?? timeLabel(expense.occurredAt)}
        </span>
      </span>
    </button>
  )
}
