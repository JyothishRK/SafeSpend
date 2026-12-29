import { createHash } from 'node:crypto'
import { addDays, dayKey, daysInMonthOf, sameTimeOn } from './zonedTime.js'

export type Frequency = 'daily' | 'weekly' | 'monthly'

/** That day of the month, or the last one of a shorter month. */
const dayInMonth = (month: string, day: number) =>
  `${month}-${String(Math.min(day, daysInMonthOf(`${month}-01`))).padStart(2, '0')}`

/** The day a monthly rule keeps to. It is saved with the rule: worked out later, a move or a February would change it. */
export const dayOfMonthAt = (at: Date, timeZone: string) => Number(dayKey(at, timeZone).slice(8))

function addMonths(month: string, n: number): string {
  return new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 7)
}

/**
 * The next time a rule is due, counted on the person's calendar. By the server's, 9:00 on the 1st in
 * Sydney is still the month before.
 */
export function advanceNextRun(
  from: Date,
  frequency: Frequency,
  interval: number,
  timeZone: string,
  dayOfMonth?: number | null,
): Date {
  const day = dayKey(from, timeZone)
  if (frequency !== 'monthly') {
    return sameTimeOn(addDays(day, frequency === 'daily' ? interval : 7 * interval), from, timeZone)
  }
  const target = dayOfMonth ?? Number(day.slice(8))
  let month = day.slice(0, 7)
  // After the person's time zone changes, `from` can be a day off, and so in the month next to the one it was for.
  for (const near of [addDays(day, -1), addDays(day, 1)]) {
    if (dayInMonth(near.slice(0, 7), target) === near) month = near.slice(0, 7)
  }
  return sameTimeOn(dayInMonth(addMonths(month, interval), target), from, timeZone)
}

const LONGEST_STEP_DAYS = { daily: 1, weekly: 7, monthly: 31 }

/** The first time a rule is due from `cutoff` on. It jumps, since stepping from years ago would hold up the server. */
export function skipTo(
  cutoff: Date,
  from: Date,
  frequency: Frequency,
  interval: number,
  timeZone: string,
  dayOfMonth?: number | null,
): Date {
  let at = from
  while (at < cutoff) {
    const steps = Math.floor((+cutoff - +at) / (LONGEST_STEP_DAYS[frequency] * interval * 86_400_000))
    at = advanceNextRun(at, frequency, interval * Math.max(1, steps), timeZone, dayOfMonth)
  }
  return at
}

/** The id of the expense for one occurrence of a rule: always the same one, so that it is recorded only once. */
export function occurrenceId(ruleId: string, occurredAt: Date): string {
  const hex = createHash('sha256').update(`${ruleId}|${occurredAt.toISOString()}`).digest('hex')
  // Version 8 is the UUID version for ids made in a way of one's own.
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-a${hex.slice(17, 20)}-${hex.slice(20, 32)}`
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
  // Clamp against the current month's length up front — constructing with an
  // out-of-range day (e.g. the 31st in February) silently overflows into the
  // next month, before the d <= now check below ever gets a chance to fire.
  const currentMaxDay = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate()
  const d = new Date(now.getFullYear(), now.getMonth(), Math.min(target, currentMaxDay), 9, 0, 0, 0)
  if (d <= now) {
    d.setDate(1)
    d.setMonth(d.getMonth() + interval)
    const maxDay = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
    d.setDate(Math.min(target, maxDay))
  }
  return d
}
