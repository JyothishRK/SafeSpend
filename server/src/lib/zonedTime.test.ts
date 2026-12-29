import { describe, expect, it } from 'vitest'
import { addDays, dayKey, daysInMonthOf, isTimeZone, zonedInstant } from './zonedTime.js'

describe('zonedTime', () => {
  it('uses the calendar of the zone, not of the server', () => {
    const early = new Date('2026-12-25T20:00:00Z') // 1:30 AM on the 26th in India
    expect(dayKey(early, 'Asia/Kolkata')).toBe('2026-12-26')
    expect(dayKey(early, 'UTC')).toBe('2026-12-25')
  })

  it('finds midnight and noon in the zone', () => {
    expect(zonedInstant('2026-12-26', 'Asia/Kolkata').toISOString()).toBe('2026-12-25T18:30:00.000Z')
    expect(zonedInstant('2026-12-26', 'Asia/Kolkata', 12).toISOString()).toBe('2026-12-26T06:30:00.000Z')
  })

  it('handles the days on which clocks change', () => {
    expect(zonedInstant('2026-03-08', 'America/New_York').toISOString()).toBe('2026-03-08T05:00:00.000Z')
    expect(zonedInstant('2026-03-09', 'America/New_York').toISOString()).toBe('2026-03-09T04:00:00.000Z')
    expect(zonedInstant('2026-11-02', 'America/New_York').toISOString()).toBe('2026-11-02T05:00:00.000Z')
  })

  it('starts a day that has no midnight at 1:00', () => {
    expect(zonedInstant('2026-09-06', 'America/Santiago').toISOString()).toBe('2026-09-06T04:00:00.000Z')
    expect(zonedInstant('2026-09-07', 'America/Santiago').toISOString()).toBe('2026-09-07T03:00:00.000Z')
  })

  it('counts days across months and leap years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(daysInMonthOf('2028-02-10')).toBe(29)
    expect(daysInMonthOf('2026-12-01')).toBe(31)
  })

  it('rejects unknown zones', () => {
    expect(isTimeZone('Asia/Kolkata')).toBe(true)
    expect(isTimeZone('Mars/Base')).toBe(false)
  })
})
