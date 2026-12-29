import { afterEach, describe, expect, it } from 'vitest'
import { useSettingsStore } from './useSettingsStore'

describe('setCategoryBudget', () => {
  afterEach(() => useSettingsStore.setState({ categoryBudgets: {} }))
  const set = useSettingsStore.getState().setCategoryBudget
  const budgets = () => useSettingsStore.getState().categoryBudgets

  it('sets and replaces a limit without touching others', () => {
    set('a', 50000)
    set('b', 20000)
    set('a', 70000)
    expect(budgets()).toEqual({ a: 70000, b: 20000 })
  })

  it('removes the limit on null or 0', () => {
    set('a', 50000)
    set('b', 20000)
    set('a', null)
    set('b', 0)
    expect(budgets()).toEqual({})
  })

  it('survives persisted state from before the key existed', () => {
    useSettingsStore.setState({ categoryBudgets: undefined as never })
    set('a', 50000)
    expect(budgets()).toEqual({ a: 50000 })
  })
})

describe('forgetAccount', () => {
  afterEach(() => useSettingsStore.setState({ categoryBudgets: {} }))

  it('clears per-category budget limits so the next person on this device does not inherit them', () => {
    useSettingsStore.getState().setCategoryBudget('food', 50000)
    useSettingsStore.getState().forgetAccount()
    expect(useSettingsStore.getState().categoryBudgets).toEqual({})
  })
})
