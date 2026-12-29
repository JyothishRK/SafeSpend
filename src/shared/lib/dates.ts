import {
  format,
  getDaysInMonth,
  isSameDay,
  isSameMonth,
  isToday,
  isYesterday,
  parseISO,
  startOfDay,
} from 'date-fns'

export const monthKey = (d: Date) => format(d, 'yyyy-MM')

/**
 * Day/month keys for a stored UTC timestamp, in the user's LOCAL timezone.
 * Never bucket by slicing the raw ISO string — a 3:00 AM IST expense is
 * still the previous day in UTC and lands on the wrong calendar day.
 */
export const localDayKey = (iso: string) => format(parseISO(iso), 'yyyy-MM-dd')
export const localMonthKey = (iso: string) => format(parseISO(iso), 'yyyy-MM')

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

/** Whether `occurredAt` falls on a calendar day strictly before `day`. */
export function isExpenseBeforeDay(occurredAt: string, day: Date): boolean {
  return parseISO(occurredAt) < startOfDay(day)
}

export function friendlyDay(iso: string): string {
  const d = parseISO(iso)
  if (isToday(d)) return 'Today'
  if (isYesterday(d)) return 'Yesterday'
  return format(d, 'EEE, d MMM')
}

export const timeLabel = (iso: string) => format(parseISO(iso), 'h:mm a')

export const dayLabel = (d: Date) => format(d, 'EEEE, d MMMM')
