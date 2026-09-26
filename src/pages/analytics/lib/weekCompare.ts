import { addDays, format, isAfter, isSameDay, startOfDay, startOfWeek, subWeeks } from 'date-fns'
import { localDayKey } from '@/shared/lib/dates'

export type DayCompare = {
  /** yyyy-MM-dd of the current-week day */
  key: string
  /** short weekday label, Mon → Sun */
  label: string
  /** current-week spend in MAJOR units — Recharts plots these directly */
  current: number
  /** same weekday last week, in major units */
  previous: number
  isToday: boolean
  /** later this week: no spend can exist yet, so `current` is 0 */
  isFuture: boolean
}

const dayKey = (d: Date) => format(d, 'yyyy-MM-dd')

/**
 * This week against last week, aligned Monday → Sunday so the same weekday
 * sits in the same slot. Days after today are truncated to 0 rather than
 * plotted as real zeroes — an empty Friday isn't a no-spend Friday yet.
 */
export function weekCompare(
  expenses: { amount: number; occurredAt: string }[],
  now: Date,
): DayCompare[] {
  const byDay = new Map<string, number>()
  for (const e of expenses) {
    const k = localDayKey(e.occurredAt)
    byDay.set(k, (byDay.get(k) ?? 0) + e.amount)
  }

  const today = startOfDay(now)
  const weekStart = startOfWeek(now, { weekStartsOn: 1 })

  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(weekStart, i)
    const isFuture = isAfter(startOfDay(day), today)
    return {
      key: dayKey(day),
      label: format(day, 'EEE'),
      current: isFuture ? 0 : (byDay.get(dayKey(day)) ?? 0) / 100,
      previous: (byDay.get(dayKey(subWeeks(day, 1))) ?? 0) / 100,
      isToday: isSameDay(day, now),
      isFuture,
    }
  })
}
