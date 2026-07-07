/** Client-side mirror of server/src/lib/recurring.ts */

import type { RecurringFrequency } from '@/types'

export function advanceNextRun(
  from: Date,
  frequency: RecurringFrequency,
  interval: number,
  dayOfMonth?: number | null,
): Date {
  const next = new Date(from)
  if (frequency === 'daily') {
    next.setDate(next.getDate() + interval)
    return next
  }
  if (frequency === 'weekly') {
    next.setDate(next.getDate() + 7 * interval)
    return next
  }
  const targetDay = dayOfMonth ?? from.getDate()
  next.setMonth(next.getMonth() + interval)
  const maxDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
  next.setDate(Math.min(targetDay, maxDay))
  return next
}

export function initialNextRun(
  frequency: RecurringFrequency,
  interval: number,
  dayOfWeek?: number | null,
  dayOfMonth?: number | null,
  now = new Date(),
): Date {
  if (frequency === 'daily') {
    const d = new Date(now)
    d.setHours(9, 0, 0, 0)
    if (d <= now) d.setDate(d.getDate() + interval)
    return d
  }
  if (frequency === 'weekly') {
    const target = dayOfWeek ?? now.getDay()
    const d = new Date(now)
    d.setHours(9, 0, 0, 0)
    let diff = (target - d.getDay() + 7) % 7
    if (diff === 0 && d <= now) diff = 7 * interval
    d.setDate(d.getDate() + diff)
    if (d <= now) d.setDate(d.getDate() + 7 * interval)
    return d
  }
  const target = dayOfMonth ?? now.getDate()
  const d = new Date(now.getFullYear(), now.getMonth(), target, 9, 0, 0, 0)
  if (d <= now) {
    d.setMonth(d.getMonth() + interval)
    const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    d.setDate(Math.min(target, maxDay))
  }
  return d
}
