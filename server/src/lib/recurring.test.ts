import { describe, expect, it } from 'vitest'
import { advanceNextRun, dayOfMonthAt, skipTo, type Frequency } from './recurring.js'
import { dayKey, timeOf, zonedInstant } from './zonedTime.js'

function runs(first: string, zone: string, frequency: Frequency, count: number, dayOfMonth?: number, interval = 1) {
  const days: string[] = []
  let at = zonedInstant(first, zone, 9)
  for (let i = 0; i < count; i++) {
    at = advanceNextRun(at, frequency, interval, zone, dayOfMonth)
    expect(timeOf(at, zone)).toBe('09:00')
    days.push(dayKey(at, zone))
  }
  return days
}

describe('advanceNextRun', () => {
  it('stays on the 1st wherever the person lives, also when clocks change', () => {
    for (const zone of ['Asia/Kolkata', 'Australia/Sydney', 'Pacific/Auckland', 'America/Los_Angeles', 'Pacific/Honolulu', 'UTC']) {
      expect(runs('2027-03-01', zone, 'monthly', 4, 1)).toEqual(['2027-04-01', '2027-05-01', '2027-06-01', '2027-07-01'])
      expect(runs('2027-03-01', zone, 'monthly', 1)).toEqual(['2027-04-01'])
    }
  })

  it('uses the last day of a shorter month, then goes back', () => {
    expect(runs('2027-01-31', 'Australia/Sydney', 'monthly', 3, 31)).toEqual(['2027-02-28', '2027-03-31', '2027-04-30'])
    expect(runs('2027-11-30', 'America/New_York', 'monthly', 2, 30, 3)).toEqual(['2028-02-29', '2028-05-30'])
  })

  it('counts days and weeks on the calendar', () => {
    expect(runs('2027-03-12', 'America/New_York', 'daily', 3)).toEqual(['2027-03-13', '2027-03-14', '2027-03-15'])
    expect(runs('2027-12-27', 'Pacific/Auckland', 'weekly', 2, undefined, 2)).toEqual(['2028-01-10', '2028-01-24'])
  })

  it('does not run twice around the 1st after the person moves to another time zone', () => {
    const made = zonedInstant('2027-03-01', 'Asia/Kolkata', 9) // the evening of 28 February in Los Angeles
    expect(dayKey(advanceNextRun(made, 'monthly', 1, 'America/Los_Angeles', 1), 'America/Los_Angeles')).toBe('2027-04-01')
    const west = zonedInstant('2027-03-31', 'America/Los_Angeles', 9) // 1 April in Auckland
    expect(dayKey(advanceNextRun(west, 'monthly', 1, 'Pacific/Auckland', 31), 'Pacific/Auckland')).toBe('2027-04-30')
  })
})

describe('skipTo', () => {
  it('lands where stepping would, without the steps', () => {
    const cutoff = new Date('2027-01-10T00:00:00Z')
    for (const [frequency, interval] of [['daily', 1], ['daily', 5], ['weekly', 3], ['monthly', 1], ['monthly', 7]] as const) {
      const from = zonedInstant('2019-08-31', 'America/New_York', 9)
      let stepped = from
      while (stepped < cutoff) stepped = advanceNextRun(stepped, frequency, interval, 'America/New_York', 31)
      expect(skipTo(cutoff, from, frequency, interval, 'America/New_York', 31)).toEqual(stepped)
    }
  })

  it('takes no time for a date long ago', () => {
    const start = performance.now()
    skipTo(new Date('2027-01-10'), new Date('1000-01-01T09:00:00Z'), 'daily', 1, 'America/New_York')
    expect(performance.now() - start).toBeLessThan(200)
  })
})

it('dayOfMonthAt reads the calendar of the person', () => {
  expect(dayOfMonthAt(new Date('2027-02-28T22:00:00Z'), 'Australia/Sydney')).toBe(1)
})
