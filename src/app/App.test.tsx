import { act, render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import App from './App'

function setVisibility(state: DocumentVisibilityState) {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
}

function budget(month: string, amount: number) {
  return { month, amount, updatedAt: '2027-01-01T00:00:00.000Z' }
}

describe('App — monthly budget carry-over', () => {
  beforeEach(() => {
    useAuthStore.setState({ mode: 'guest', lastUserId: null })
    useDataStore.setState({ budgets: {}, lastSyncAt: null, outbox: [], recurringRules: [] })
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('carries the budget forward when the app resumes after midnight on the 1st', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2027, 0, 31, 23, 0))
    useDataStore.setState({ budgets: { '2027-01': budget('2027-01', 50000) } })
    setVisibility('visible')

    const { unmount } = render(<App />)

    // left open across midnight, then resumed from background
    vi.setSystemTime(new Date(2027, 1, 1, 0, 30))
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(useDataStore.getState().budgets['2027-02']?.amount).toBe(50000)
    unmount()
  })

  it('carries the budget forward at local midnight if the app is simply left open', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2027, 0, 31, 23, 59, 0))
    useDataStore.setState({ budgets: { '2027-01': budget('2027-01', 30000) } })

    const { unmount } = render(<App />)

    expect(useDataStore.getState().budgets['2027-02']).toBeUndefined()

    act(() => {
      vi.advanceTimersByTime(60_000 + 1000)
    })

    expect(useDataStore.getState().budgets['2027-02']?.amount).toBe(30000)
    unmount()
  })

  it('carries the budget forward once a sync completes', () => {
    vi.useFakeTimers()
    // Mounts while January's budget is still current, so the mount-time
    // carryBudgetForward() call has nothing to do for February yet.
    vi.setSystemTime(new Date(2027, 0, 15, 9, 0))
    useDataStore.setState({ budgets: { '2027-01': budget('2027-01', 70000) } })

    const { unmount } = render(<App />)

    // The device's clock rolls into February with the app already open, and
    // no resume/visibility event fires — only a background sync completes.
    vi.setSystemTime(new Date(2027, 1, 1, 9, 0))
    expect(useDataStore.getState().budgets['2027-02']).toBeUndefined()

    act(() => {
      useDataStore.setState({ lastSyncAt: '2027-02-01T09:00:00.000Z' })
    })

    expect(useDataStore.getState().budgets['2027-02']?.amount).toBe(70000)
    unmount()
  })

  it('does not touch a budget that already exists for the current month', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date(2027, 1, 1, 9, 0))
    useDataStore.setState({
      budgets: { '2027-01': budget('2027-01', 70000), '2027-02': budget('2027-02', 100) },
    })

    const { unmount } = render(<App />)
    setVisibility('visible')
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'))
    })

    expect(useDataStore.getState().budgets['2027-02']?.amount).toBe(100)
    unmount()
  })
})
