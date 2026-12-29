import { describe, expect, it } from 'vitest'
import { EXAMPLE, isLaunched, tomorrowAfter } from './facts'

describe('landing page facts', () => {
  it('names Product Hunt as live only from the launch on', () => {
    expect(isLaunched(Date.parse('2027-01-07T08:00:59Z'))).toBe(false)
    expect(isLaunched(Date.parse('2027-01-07T13:31:00+05:30'))).toBe(true)
  })

  it('shows the same sums as the app', () => {
    expect(EXAMPLE.left / EXAMPLE.days).toBe(EXAMPLE.today)
    expect([0, 10, 85, 160, 200].map(tomorrowAfter)).toEqual([102, 100, 85, 70, 62])
  })
})
