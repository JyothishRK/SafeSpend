import { afterEach, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { processDueRecurringRules } from './process'

afterEach(() => vi.useRealTimers())

it("brings a guest's rule for the 31st back to the 31st after February", () => {
  useAuthStore.setState({ mode: 'guest' })
  const at = new Date(2027, 0, 31, 9).toISOString()
  const rule = { id: 'r1', title: 'Rent', amount: 100, categoryId: 'cat-food', paymentMethod: 'upi' as const, frequency: 'monthly' as const, interval: 1, nextRunAt: at, active: true, createdAt: at, updatedAt: at }
  useDataStore.setState({ expenses: [], recurringRules: [rule] })
  const due: number[] = []
  vi.useFakeTimers()
  for (const now of [new Date(2027, 1, 1), new Date(2027, 2, 1)]) {
    vi.setSystemTime(now)
    expect(processDueRecurringRules()).toBe(1)
    due.push(new Date(useDataStore.getState().recurringRules[0]!.nextRunAt).getDate())
  }
  expect(due).toEqual([28, 31])
})

it("leaves an account's rules to the server, also while signed out", () => {
  const at = new Date(2027, 0, 5, 9).toISOString()
  const rule = { id: 'r1', title: 'Rent', amount: 100, categoryId: 'cat-food', paymentMethod: 'upi' as const, frequency: 'monthly' as const, interval: 1, nextRunAt: at, active: true, createdAt: at, updatedAt: at }
  useDataStore.setState({ expenses: [], outbox: [], recurringRules: [rule] })
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2027, 0, 6))
  for (const mode of ['authenticated', 'anonymous'] as const) {
    useAuthStore.setState({ mode })
    expect(processDueRecurringRules()).toBe(0)
  }
  expect(useDataStore.getState().outbox).toEqual([])
})
