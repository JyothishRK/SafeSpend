import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  dayLabel,
  friendlyDay,
  isExpenseBeforeDay,
  isExpenseInMonth,
  isExpenseOn,
  localDayKey,
  localMonthKey,
  monthKey,
  monthLabel,
  remainingDaysInMonth,
  timeLabel,
} from '@/shared/lib/dates'

function pad(n: number) {
  return String(n).padStart(2, '0')
}

describe('monthKey', () => {
  it('formats a Date as yyyy-MM', () => {
    expect(monthKey(new Date(2026, 0, 15))).toBe('2026-01')
  })
})

describe('localDayKey / localMonthKey', () => {
  it('buckets by the LOCAL calendar day, not a UTC string slice', () => {
    const iso = '2026-01-15T20:30:00.000Z'
    const local = new Date(iso)
    const expectedDayKey = `${local.getFullYear()}-${pad(local.getMonth() + 1)}-${pad(local.getDate())}`
    const expectedMonthKey = `${local.getFullYear()}-${pad(local.getMonth() + 1)}`
    expect(localDayKey(iso)).toBe(expectedDayKey)
    expect(localMonthKey(iso)).toBe(expectedMonthKey)
  })
})

describe('monthLabel', () => {
  it('formats a "yyyy-MM" key into a readable month/year', () => {
    expect(monthLabel('2026-01')).toBe('January 2026')
  })
})

describe('remainingDaysInMonth', () => {
  it('counts today plus remaining days in the month', () => {
    expect(remainingDaysInMonth(new Date(2026, 0, 15))).toBe(17) // 31 - 15 + 1
  })

  it('returns 1 on the last day of the month', () => {
    expect(remainingDaysInMonth(new Date(2026, 0, 31))).toBe(1)
  })

  it('returns the full day count on the first day of the month', () => {
    expect(remainingDaysInMonth(new Date(2026, 1, 1))).toBe(28) // Feb 2026, non-leap
  })
})

describe('isExpenseOn', () => {
  it('is true for the same calendar day regardless of time', () => {
    expect(isExpenseOn('2026-01-15T23:59:00', new Date(2026, 0, 15, 0, 1, 0))).toBe(true)
  })

  it('is false for a different calendar day', () => {
    expect(isExpenseOn('2026-01-14T23:59:00', new Date(2026, 0, 15, 0, 1, 0))).toBe(false)
  })
})

describe('isExpenseInMonth', () => {
  it('is true for the same month and year', () => {
    expect(isExpenseInMonth('2026-01-05T00:00:00', new Date(2026, 0, 20))).toBe(true)
  })

  it('is false for the same month number in a different year', () => {
    expect(isExpenseInMonth('2025-01-05T00:00:00', new Date(2026, 0, 20))).toBe(false)
  })

  it('is false for a different month', () => {
    expect(isExpenseInMonth('2026-02-01T00:00:00', new Date(2026, 0, 20))).toBe(false)
  })
})

describe('isExpenseBeforeDay', () => {
  it('is true for a calendar day strictly before the given day', () => {
    expect(isExpenseBeforeDay('2026-01-14T23:59:00', new Date(2026, 0, 15, 0, 1, 0))).toBe(true)
  })

  it('is false for the same calendar day, regardless of time', () => {
    expect(isExpenseBeforeDay('2026-01-15T00:00:01', new Date(2026, 0, 15, 23, 0, 0))).toBe(false)
  })

  it('is false for a day after the given day', () => {
    expect(isExpenseBeforeDay('2026-01-16T00:00:00', new Date(2026, 0, 15))).toBe(false)
  })
})

describe('friendlyDay', () => {
  const fixedNow = new Date(2026, 0, 15, 12, 0, 0)

  afterEach(() => {
    vi.useRealTimers()
  })

  it('returns "Today" for the current date', () => {
    vi.useFakeTimers()
    vi.setSystemTime(fixedNow)
    expect(friendlyDay('2026-01-15T08:00:00')).toBe('Today')
  })

  it('returns "Yesterday" for the previous date', () => {
    vi.useFakeTimers()
    vi.setSystemTime(fixedNow)
    expect(friendlyDay('2026-01-14T08:00:00')).toBe('Yesterday')
  })

  it('falls back to a formatted date for anything older', () => {
    vi.useFakeTimers()
    vi.setSystemTime(fixedNow)
    expect(friendlyDay('2026-01-10T08:00:00')).toBe('Sat, 10 Jan')
  })
})

describe('timeLabel', () => {
  it('formats a morning time', () => {
    expect(timeLabel('2026-01-15T09:05:00')).toBe('9:05 AM')
  })

  it('formats an afternoon time', () => {
    expect(timeLabel('2026-01-15T15:30:00')).toBe('3:30 PM')
  })
})

describe('dayLabel', () => {
  it('formats a Date as weekday, day, month', () => {
    expect(dayLabel(new Date(2026, 0, 15))).toBe('Thursday, 15 January')
  })
})
