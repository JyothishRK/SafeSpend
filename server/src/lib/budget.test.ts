import { describe, expect, it } from 'vitest'
import { budgetSummary } from './budget.js'

describe('budgetSummary', () => {
  it('computes dailyLimit and savings as before, when history is present', () => {
    const now = new Date(2026, 0, 15) // Jan 15 2026, 31 days
    const summary = budgetSummary(3100, 280, 30, now, 'INR', true)
    expect(summary.dailyLimit).toBe(100)
    // savings = dailyLimit * completedDays - (spentMonth - spentToday) = 100*14 - 250
    expect(summary.savings).toBe(1150)
    expect(summary.hasHistory).toBe(true)
  })

  it('carries hasHistory through unchanged when there is none', () => {
    const now = new Date(2026, 0, 15)
    const summary = budgetSummary(3100, 0, 0, now, 'INR', false)
    expect(summary.hasHistory).toBe(false)
    // The underlying numbers are unaffected — callers decide whether to show them.
    expect(summary.savings).toBe(1400)
  })

  it('defaults hasHistory to true for a caller that does not pass it', () => {
    const now = new Date(2026, 0, 15)
    const summary = budgetSummary(3100, 280, 30, now, 'INR')
    expect(summary.hasHistory).toBe(true)
  })
})
