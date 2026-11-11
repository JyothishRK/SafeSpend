import { Pencil, Trash2 } from 'lucide-react'
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { useRef, useState } from 'react'
import { CategoryIcon } from '@/molecules/CategoryIcon'
import { timeLabel } from '@/shared/lib/dates'
import { formatMoney } from '@/shared/lib/money'
import { SPRING_SNAPPY } from '@/shared/lib/motion'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { deleteExpenseWithUndo } from '@/shared/stores/useToastStore'
import { useUiStore } from '@/shared/stores/useUiStore'
import type { Expense } from '@/types'

interface ExpenseCardProps {
  expense: Expense
  /** show time (default) or date context where the list spans days */
  meta?: string
  /** position in list, drives the staggered entrance delay */
  index?: number
}

/** Width of the revealed Edit + Delete area (two 56px targets). */
const ACTIONS_W = 112

export function ExpenseCard({ expense, meta, index = 0 }: ExpenseCardProps) {
  const category = useDataStore((s) => s.categories.find((c) => c.id === expense.categoryId))
  const currency = useSettingsStore((s) => s.currency)
  const openDetails = useUiStore((s) => s.openDetails)
  const openExpenseSheet = useUiStore((s) => s.openExpenseSheet)
  const reduceMotion = useReducedMotion()

  const [revealed, setRevealed] = useState(false)
  const x = useMotionValue(0)
  // The action strip is only as wide as the gap the row has vacated, so the
  // row itself needs no opaque background to hide it.
  const stripWidth = useTransform(x, (v) => Math.max(0, -v))
  const dragged = useRef(false)

  const settle = (open: boolean) => {
    setRevealed(open)
    const target = open ? -ACTIONS_W : 0
    if (reduceMotion) {
      x.stop()
      x.set(target)
    } else {
      animate(x, target, SPRING_SNAPPY)
    }
  }

  return (
    <motion.div
      layout={!reduceMotion}
      initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduceMotion ? { opacity: 0 } : { opacity: 0, x: -24, transition: { duration: 0.2 } }}
      transition={
        reduceMotion
          ? { duration: 0.15 }
          : { ...SPRING_SNAPPY, delay: Math.min(index * 0.04, 0.3) }
      }
      className="relative overflow-hidden border-b border-border last:border-b-0"
    >
      <motion.div
        aria-hidden={!revealed}
        style={{ width: stripWidth }}
        className="absolute inset-y-0 right-0 overflow-hidden"
      >
        <div className="absolute inset-y-0 right-0 flex w-full" style={{ minWidth: ACTIONS_W }}>
          <button
            type="button"
            tabIndex={revealed ? 0 : -1}
            aria-label={`Edit ${expense.title}`}
            onClick={() => {
              settle(false)
              openExpenseSheet({ expense })
            }}
            className="flex min-h-11 min-w-11 flex-1 items-center justify-center bg-muted text-foreground"
          >
            <Pencil className="size-5" />
          </button>
          <button
            type="button"
            tabIndex={revealed ? 0 : -1}
            aria-label={`Delete ${expense.title}`}
            onClick={() => deleteExpenseWithUndo(expense)}
            className="flex min-h-11 min-w-11 flex-1 items-center justify-center bg-destructive text-destructive-foreground"
          >
            <Trash2 className="size-5" />
          </button>
        </div>
      </motion.div>

      <motion.button
        drag="x"
        dragDirectionLock
        dragConstraints={{ left: -ACTIONS_W, right: 0 }}
        dragElastic={reduceMotion ? 0 : { left: 0.2, right: 0.05 }}
        dragMomentum={false}
        style={{ x, touchAction: 'pan-y' }}
        onPointerDown={() => {
          dragged.current = false
        }}
        onDragStart={() => {
          dragged.current = true
        }}
        onDragEnd={(_, info) => {
          const flick = Math.abs(info.velocity.x) > 300
          settle(flick ? info.velocity.x < 0 : x.get() < -ACTIONS_W / 2)
        }}
        onClick={() => {
          // The click that ends a drag is not a tap.
          if (dragged.current) return
          if (revealed) settle(false)
          else openDetails(expense.id)
        }}
        whileTap={
          reduceMotion
            ? undefined
            : { scale: 0.98, transition: { type: 'spring', stiffness: 500, damping: 30 } }
        }
        className="relative flex w-full items-center gap-3 py-3 text-left"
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
    </motion.div>
  )
}
