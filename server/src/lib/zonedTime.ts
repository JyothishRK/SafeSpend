/** Calendar-day helpers for a named time zone. The server itself may run in UTC. */

/** Callers name the zone in any spelling, so the cache is capped. */
const MAX_CACHED = 200
const formatters = new Map<string, Intl.DateTimeFormat>()
function formatter(timeZone: string) {
  let f = formatters.get(timeZone)
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
    if (formatters.size >= MAX_CACHED) formatters.clear()
    formatters.set(timeZone, f)
  }
  return f
}

export function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value })
    return true
  } catch {
    return false
  }
}

function parts(at: Date, timeZone: string): Record<string, string> {
  return Object.fromEntries(formatter(timeZone).formatToParts(at).map((p) => [p.type, p.value]))
}

/** yyyy-MM-dd of an instant, as a calendar in that zone shows it. */
export function dayKey(at: Date, timeZone: string): string {
  const p = parts(at, timeZone)
  return `${p.year}-${p.month}-${p.day}`
}

/** 0 to 23, as a clock in that zone shows it. */
export function hourOf(at: Date, timeZone: string): number {
  return Number(parts(at, timeZone).hour)
}

/** HH:mm, as a clock in that zone shows it. */
export function timeOf(at: Date, timeZone: string): string {
  const p = parts(at, timeZone)
  return `${p.hour}:${p.minute}`
}

function offsetMs(at: number, timeZone: string): number {
  const p = parts(new Date(at), timeZone)
  const wall = Date.UTC(+p.year!, +p.month! - 1, +p.day!, +p.hour!, +p.minute!, +p.second!)
  return wall - Math.floor(at / 1000) * 1000
}

/** The instant at which a clock in the zone shows this day and time, in milliseconds from midnight. */
function atWall(day: string, timeZone: string, ms: number): Date {
  const wall = Date.parse(`${day}T00:00:00.000Z`) + ms
  const guess = wall - offsetMs(wall, timeZone)
  const at = new Date(wall - offsetMs(guess, timeZone)) // second pass settles daylight-saving edges
  // Where clocks go forward at midnight, the day has no 0:00 and starts at 1:00.
  return dayKey(at, timeZone) < day ? new Date(guess) : at
}

/** The instant at which `hour` o'clock on that day falls in the zone. */
export function zonedInstant(day: string, timeZone: string, hour = 0): Date {
  return atWall(day, timeZone, hour * 3_600_000)
}

/** Another day at the time of day that `at` has in the zone. */
export function sameTimeOn(day: string, at: Date, timeZone: string): Date {
  const midnight = Date.parse(`${dayKey(at, timeZone)}T00:00:00.000Z`)
  return atWall(day, timeZone, at.getTime() + offsetMs(at.getTime(), timeZone) - midnight)
}

export function addDays(day: string, n: number): string {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + n * 86_400_000).toISOString().slice(0, 10)
}

export function daysInMonthOf(day: string): number {
  return new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7), 0)).getUTCDate()
}
