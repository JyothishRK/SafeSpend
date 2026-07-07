/** Advance a recurring rule's next run date. */

export type Frequency = 'daily' | 'weekly' | 'monthly'

export function advanceNextRun(
  from: Date,
  frequency: Frequency,
  interval: number,
  _dayOfWeek?: number | null,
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
  // monthly
  const targetDay = dayOfMonth ?? from.getDate()
  next.setMonth(next.getMonth() + interval)
  const maxDay = new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate()
  next.setDate(Math.min(targetDay, maxDay))
  return next
}

/** First nextRunAt when creating a rule (starts from today or next occurrence). */
export function initialNextRun(
  frequency: Frequency,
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
    else if (diff === 0) diff = 0
    else if (d > now) diff = diff
    d.setDate(d.getDate() + (diff === 0 ? 0 : diff))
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
