import {
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  format,
  getDay,
  isAfter,
  isSameDay,
  isSameMonth,
  isToday,
  startOfMonth,
} from 'date-fns'
import { CalendarDays, ChevronLeft, ChevronRight, Flame, Plus } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useMemo, useState } from 'react'
import { EmptyState } from '@/molecules/EmptyState'
import { PageHeader } from '@/molecules/PageHeader'
import { Button } from '@/atoms/button'
import { Card } from '@/atoms/card'
import { ExpenseCard } from '@/organisms/expenses/ExpenseCard'
import { cn } from '@/shared/lib/cn'
import { dayLabel, localDayKey } from '@/shared/lib/dates'
import { formatMoney } from '@/shared/lib/money'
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

  return (
    <div className="space-y-5">
      <PageHeader title="Calendar" subtitle="Your spending, day by day" />

      <Card className="p-4">
        <div className="mb-3 flex items-center justify-between">
          <button
            aria-label="Previous month"
            onClick={() => setMonth((m) => addMonths(m, -1))}
            className="flex size-11 items-center justify-center rounded-full hover:bg-muted"
          >
            <ChevronLeft className="size-4.5" />
          </button>
          <span className="text-[15px] font-semibold">{format(month, 'MMMM yyyy')}</span>
          <button
            aria-label="Next month"
            onClick={() => canGoNext && setMonth((m) => addMonths(m, 1))}
            disabled={!canGoNext}
            className="flex size-11 items-center justify-center rounded-full hover:bg-muted disabled:opacity-30"
          >
            <ChevronRight className="size-4.5" />
          </button>
        </div>

        <div className="grid grid-cols-7 gap-1 text-center">
          {WEEKDAYS.map((d, i) => (
            <span key={i} className="pb-1 text-[11px] font-medium text-muted-foreground">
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
            const heat = monthMax > 0 ? total / monthMax : 0
            return (
              <button
                key={keyOf(d)}
                onClick={() => setSelected(d)}
                disabled={isFuture}
                aria-label={`${format(d, 'd MMMM')}${total ? `, spent ${formatMoney(total, currency)}` : ', no expenses'}`}
                className={cn(
                  'relative flex aspect-square flex-col items-center justify-center rounded-xl text-[13px] transition-all',
                  isFuture && 'opacity-30',
                  isSameDay(d, selected) && 'ring-2 ring-primary',
                  isToday(d) && 'font-bold text-primary',
                  !isFuture &&
                    total === 0 &&
                    isSameMonth(d, now) &&
                    'text-muted-foreground',
                  heat > 0 &&
                    (heat > 0.66
                      ? 'bg-primary/30'
                      : heat > 0.33
                        ? 'bg-primary/18'
                        : 'bg-primary/8'),
                )}
              >
                {d.getDate()}
                {isHighest && <Flame className="absolute top-0.5 right-0.5 size-3 text-warning" />}
                {total > 0 && <span className="absolute bottom-1 size-1 rounded-full bg-primary" />}
              </button>
            )
          })}
        </div>

        <div className="mt-3 flex justify-between border-t pt-3 text-[12px] text-muted-foreground">
          <span>
            Total <strong className="tnum text-foreground">{formatMoney(monthTotal, currency)}</strong>
          </span>
          <span>
            Daily avg{' '}
            <strong className="tnum text-foreground">
              {formatMoney(pastDays.length ? Math.round(monthTotal / pastDays.length) : 0, currency)}
            </strong>
          </span>
          <span>
            No-spend <strong className="text-foreground">{noSpendDays}d</strong>
          </span>
        </div>
      </Card>

      <section aria-label="Selected day">
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{dayLabel(selected)}</h2>
          {selectedExpenses.length > 0 && (
            <span className="tnum text-[13px] font-medium text-muted-foreground">
              {formatMoney(selectedTotal, currency)}
            </span>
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
          <div className="space-y-2.5">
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
