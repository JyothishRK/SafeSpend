import {
  format,
  getDaysInMonth,
  isSameDay,
  isSameMonth,
  isToday,
  isYesterday,
  parseISO,
} from 'date-fns'

export const monthKey = (d: Date) => format(d, 'yyyy-MM')

export const monthLabel = (key: string) => format(parseISO(`${key}-01`), 'MMMM yyyy')

/** Days left in `date`'s month, counting `date` itself. */
export function remainingDaysInMonth(date: Date): number {
  return getDaysInMonth(date) - date.getDate() + 1
}

export function isExpenseOn(occurredAt: string, day: Date): boolean {
  return isSameDay(parseISO(occurredAt), day)
}

export function isExpenseInMonth(occurredAt: string, ref: Date): boolean {
  return isSameMonth(parseISO(occurredAt), ref)
}

export function friendlyDay(iso: string): string {
  const d = parseISO(iso)
  if (isToday(d)) return 'Today'
  if (isYesterday(d)) return 'Yesterday'
  return format(d, 'EEE, d MMM')
}

export const timeLabel = (iso: string) => format(parseISO(iso), 'h:mm a')

export const dayLabel = (d: Date) => format(d, 'EEEE, d MMMM')
