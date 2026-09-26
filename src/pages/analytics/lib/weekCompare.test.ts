import { describe, expect, it } from 'vitest'
import { weekCompare } from '@/pages/analytics/lib/weekCompare'

const spend = (amount: number, occurredAt: string) => ({ amount, occurredAt })

// September 2026: the 21st is a Monday, so the 23rd is a Wednesday and the
// 27th is the Sunday that closes the same week.
const WEDNESDAY = new Date(2026, 8, 23, 12, 0)

describe('weekCompare', () => {
  it('aligns both weeks Monday → Sunday', () => {
    const days = weekCompare([], WEDNESDAY)
    expect(days).toHaveLength(7)
    expect(days.map((d) => d.label)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
    expect(days[0]!.key).toBe('2026-09-21')
    expect(days[6]!.key).toBe('2026-09-27')
  })

  it('buckets spend into the matching weekday of each week, in major units', () => {
    const days = weekCompare(
      [
        spend(12550, '2026-09-21T09:00:00'), // this Monday
        spend(1000, '2026-09-21T20:00:00'), // same day, summed
        spend(5000, '2026-09-14T09:00:00'), // last Monday
        spend(2500, '2026-09-22T09:00:00'), // this Tuesday
      ],
      WEDNESDAY,
    )
    expect(days[0]!.current).toBe(135.5)
    expect(days[0]!.previous).toBe(50)
    expect(days[1]!.current).toBe(25)
    expect(days[1]!.previous).toBe(0)
  })

  it('marks today and truncates the rest of the week to zero', () => {
    const days = weekCompare([spend(9999, '2026-09-25T09:00:00')], WEDNESDAY)
    expect(days.map((d) => d.isToday)).toEqual([false, false, true, false, false, false, false])
    expect(days.map((d) => d.isFuture)).toEqual([false, false, false, true, true, true, true])
    // Friday is still ahead of us — a stray future-dated expense must not plot.
    expect(days[4]!.current).toBe(0)
  })

  it('keeps last week whole even where this week is truncated', () => {
    const days = weekCompare([spend(4000, '2026-09-18T09:00:00')], WEDNESDAY)
    expect(days[4]!.isFuture).toBe(true)
    expect(days[4]!.previous).toBe(40)
  })

  it('treats Monday as the first day of its own week', () => {
    const days = weekCompare([], new Date(2026, 8, 21, 8, 0))
    expect(days[0]!.key).toBe('2026-09-21')
    expect(days[0]!.isToday).toBe(true)
    expect(days.slice(1).every((d) => d.isFuture)).toBe(true)
  })

  it('treats Sunday as the last day of the week that began on Monday', () => {
    const days = weekCompare([], new Date(2026, 8, 27, 23, 0))
    expect(days[0]!.key).toBe('2026-09-21')
    expect(days[6]!.isToday).toBe(true)
    expect(days.some((d) => d.isFuture)).toBe(false)
  })

  it('spans the month boundary without losing days', () => {
    // Wednesday 2 September 2026 — the week starts on Monday 31 August.
    const days = weekCompare(
      [
        spend(3000, '2026-08-31T09:00:00'), // this week, previous month
        spend(1500, '2026-08-24T09:00:00'), // last week, previous month
        spend(700, '2026-09-01T09:00:00'),
      ],
      new Date(2026, 8, 2, 12, 0),
    )
    expect(days.map((d) => d.key)).toEqual([
      '2026-08-31',
      '2026-09-01',
      '2026-09-02',
      '2026-09-03',
      '2026-09-04',
      '2026-09-05',
      '2026-09-06',
    ])
    expect(days[0]!.current).toBe(30)
    expect(days[0]!.previous).toBe(15)
    expect(days[1]!.current).toBe(7)
  })

  it('spans the year boundary', () => {
    // Thursday 1 January 2026 — the week starts on Monday 29 December 2025.
    const days = weekCompare([spend(2000, '2025-12-29T09:00:00')], new Date(2026, 0, 1, 12, 0))
    expect(days[0]!.key).toBe('2025-12-29')
    expect(days[0]!.current).toBe(20)
    expect(days[3]!.isToday).toBe(true)
  })

  it('ignores expenses outside either week', () => {
    const days = weekCompare([spend(9999, '2026-07-01T09:00:00')], WEDNESDAY)
    expect(days.every((d) => d.current === 0 && d.previous === 0)).toBe(true)
  })
})
