import { motion, useReducedMotion } from 'motion/react'
import { CategoryIcon } from '@/molecules/CategoryIcon'
import { timeLabel } from '@/shared/lib/dates'
import { formatMoney } from '@/shared/lib/money'
import { SPRING_SNAPPY } from '@/shared/lib/motion'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { useUiStore } from '@/shared/stores/useUiStore'
import type { Expense } from '@/types'

interface ExpenseCardProps {
  expense: Expense
  /** show time (default) or date context where the list spans days */
  meta?: string
  /** position in list, drives the staggered entrance delay */
  index?: number
}

export function ExpenseCard({ expense, meta, index = 0 }: ExpenseCardProps) {
  const category = useDataStore((s) => s.categories.find((c) => c.id === expense.categoryId))
  const currency = useSettingsStore((s) => s.currency)
  const openDetails = useUiStore((s) => s.openDetails)
  const reduceMotion = useReducedMotion()

  return (
    <motion.button
      layout={!reduceMotion}
      onClick={() => openDetails(expense.id)}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -24, transition: { duration: 0.2 } }}
      transition={
        reduceMotion
          ? { duration: 0.15 }
          : { ...SPRING_SNAPPY, delay: Math.min(index * 0.04, 0.3) }
      }
      whileTap={
        reduceMotion
          ? undefined
          : { scale: 0.98, transition: { type: 'spring', stiffness: 500, damping: 30 } }
      }
      className="flex w-full items-center gap-3 rounded-card border border-border/60 bg-card p-3.5 text-left shadow-soft"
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
        <span className="block text-[11px] tracking-[0.01em] text-muted-foreground">
          {meta ?? timeLabel(expense.occurredAt)}
        </span>
      </span>
    </motion.button>
  )
}
