import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  isAfter,
  isSameDay,
  isToday,
  startOfMonth,
} from 'date-fns'
import { CalendarDays, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useMemo, useState } from 'react'
import { EmptyState } from '@/molecules/EmptyState'
import { PageHeader } from '@/molecules/PageHeader'
import { Button } from '@/atoms/button'
import { Card } from '@/atoms/card'
import { ExpenseCard } from '@/organisms/expenses/ExpenseCard'
import { cn } from '@/shared/lib/cn'
import { dayLabel, localDayKey } from '@/shared/lib/dates'
import { fitText } from '@/shared/lib/fitText'
import { formatMoney } from '@/shared/lib/money'
import { SPRING_SNAPPY } from '@/shared/lib/motion'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { useUiStore } from '@/shared/stores/useUiStore'

const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S']

export default function CalendarPage() {
  const [month, setMonth] = useState(() => startOfMonth(new Date()))
  const [selected, setSelected] = useState<Date>(() => new Date())
  const expenses = useDataStore((s) => s.expenses)
  const currency = useSettingsStore((s) => s.currency)
  const openExpenseSheet = useUiStore((s) => s.openExpenseSheet)
  const now = new Date()
  const reduceMotion = useReducedMotion()

  const days = useMemo(
    () => eachDayOfInterval({ start: startOfMonth(month), end: endOfMonth(month) }),
    [month],
  )

  const dayTotals = useMemo(() => {
    const totals = new Map<string, number>()
    for (const e of expenses) {
      const d = localDayKey(e.occurredAt)
      totals.set(d, (totals.get(d) ?? 0) + e.amount)
    }
    return totals
  }, [expenses])

  const keyOf = (d: Date) => format(d, 'yyyy-MM-dd')
  const monthMax = Math.max(0, ...days.map((d) => dayTotals.get(keyOf(d)) ?? 0))
  const monthTotal = days.reduce((s, d) => s + (dayTotals.get(keyOf(d)) ?? 0), 0)
  const pastDays = days.filter((d) => !isAfter(d, now))
  const noSpendDays = pastDays.filter((d) => !(dayTotals.get(keyOf(d)) ?? 0)).length

  const selectedExpenses = expenses
    .filter((e) => isSameDay(new Date(e.occurredAt), selected))
    .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  const selectedTotal = selectedExpenses.reduce((s, e) => s + e.amount, 0)

  // Monday-first offset for the first row
  const leadingBlanks = (getDay(days[0]) + 6) % 7
  const canGoNext = isAfter(startOfMonth(now), month)

  const dailyAverage = formatMoney(pastDays.length ? Math.round(monthTotal / pastDays.length / 100) * 100 : 0, currency)

  return (
    <div className="space-y-6">
      <PageHeader title="Calendar" subtitle="Your spending, day by day" />

      <Card className="p-4">
        <div className="mb-2 flex items-center justify-between">
          <button
            aria-label="Previous month"
            onClick={() => setMonth((m) => addMonths(m, -1))}
            className="flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          >
            <ChevronLeft className="size-4.5" />
          </button>
          <span className="text-[15px] font-semibold tracking-[-0.01em]">{format(month, 'MMMM yyyy')}</span>
          <button
            aria-label="Next month"
            onClick={() => canGoNext && setMonth((m) => addMonths(m, 1))}
            disabled={!canGoNext}
            className="flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-30"
          >
            <ChevronRight className="size-4.5" />
          </button>
        </div>

        <div className="grid grid-cols-7 text-center">
          {WEEKDAYS.map((d, i) => (
            <span key={i} className="eyebrow pb-2">
              {d}
            </span>
          ))}
          {Array.from({ length: leadingBlanks }).map((_, i) => (
            <span key={`b${i}`} />
          ))}
          {days.map((d) => {
            const total = dayTotals.get(keyOf(d)) ?? 0
            const isHighest = total > 0 && total === monthMax
            const isFuture = isAfter(d, now)
            const isSelected = isSameDay(d, selected)
            return (
              <button
                key={keyOf(d)}
                onClick={() => setSelected(d)}
                disabled={isFuture}
                aria-label={`${format(d, 'd MMMM')}${total ? `, spent ${formatMoney(total, currency)}` : ', no expenses'}`}
                className={cn(
                  'group flex aspect-square min-h-11 flex-col items-center justify-center gap-0.5',
                  isFuture && 'opacity-30',
                )}
              >
                <span
                  className={cn(
                    'tnum relative flex size-9 items-center justify-center rounded-full text-[14px] transition-colors',
                    isSelected
                      ? 'font-semibold text-primary-foreground'
                      : total > 0
                        ? 'text-foreground group-hover:bg-muted'
                        : 'text-muted-foreground group-hover:bg-muted',
                    isToday(d) && !isSelected && 'font-semibold text-foreground ring-1 ring-muted-foreground',
                  )}
                >
                  {isSelected && (
                    <motion.span
                      layoutId="calendar-selected-day"
                      transition={reduceMotion ? { duration: 0 } : SPRING_SNAPPY}
                      className="absolute inset-0 rounded-full bg-primary"
                    />
                  )}
                  <span className="relative">{d.getDate()}</span>
                </span>
                <span
                  className={cn(
                    'size-1 rounded-full',
                    total === 0 ? 'invisible' : isHighest ? 'bg-warning' : 'bg-muted-foreground',
                  )}
                />
              </button>
            )
          })}
        </div>

        <dl className="mt-3 grid grid-cols-3 border-t border-border pt-3">
          <div className="@container min-w-0">
            <dt className="eyebrow">Total</dt>
            <dd className="tnum mt-1 font-semibold" style={fitText(formatMoney(monthTotal, currency).length, 14)}>{formatMoney(monthTotal, currency)}</dd>
          </div>
          <div className="@container min-w-0 text-center">
            <dt className="eyebrow">Daily avg</dt>
            <dd className="tnum mt-1 font-semibold" style={fitText(dailyAverage.length, 14)}>
              {dailyAverage}
            </dd>
          </div>
          <div className="text-right">
            <dt className="eyebrow">No-spend</dt>
            <dd className="tnum mt-1 text-[14px] font-semibold">{noSpendDays}d</dd>
          </div>
        </dl>
      </Card>

      <section aria-label="Selected day">
        <div className="mb-2">
          <h2 className="eyebrow">{dayLabel(selected)}</h2>
          {selectedExpenses.length > 0 && (
            <p className="num-display mt-2 text-[36px]">{formatMoney(selectedTotal, currency)}</p>
          )}
        </div>
        {selectedExpenses.length === 0 ? (
          <EmptyState
            icon={CalendarDays}
            title="No expenses this day"
            description={isToday(selected) ? 'A perfect no-spend day so far.' : 'This was a no-spend day. Nice.'}
            action={
              <Button variant="secondary" onClick={() => openExpenseSheet({ defaultDate: selected })}>
                <Plus /> Add expense on this day
              </Button>
            }
          />
        ) : (
          <div>
            <AnimatePresence initial={false}>
              {selectedExpenses.map((e) => (
                <ExpenseCard key={e.id} expense={e} />
              ))}
            </AnimatePresence>
          </div>
        )}
      </section>
    </div>
  )
}
