import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES, FALLBACK_CATEGORY_ID } from '@/constants/categories'
import { scheduleSync } from '@/shared/services/sync/outbox'
import { useToastStore } from '@/shared/stores/useToastStore'
import { migrateDataStore, useDataStore, type ExpenseInput } from './useDataStore'

vi.mock('@/shared/services/sync/outbox', () => ({ scheduleSync: vi.fn() }))

const input = (title: string): ExpenseInput => ({
  title,
  amount: 100,
  categoryId: 'cat-food',
  occurredAt: new Date().toISOString(),
  paymentMethod: 'upi',
  isRecurring: false,
})

describe('addExpenses', () => {
  afterEach(() => {
    useDataStore.setState({ expenses: [], outbox: [], categories: DEFAULT_CATEGORIES })
    vi.clearAllMocks()
  })

  it('adds all in one update with outbox ops and one sync', () => {
    useDataStore.getState().addExpense(input('old'))
    vi.clearAllMocks()
    const listener = vi.fn()
    const unsub = useDataStore.subscribe(listener)
    const created = useDataStore.getState().addExpenses([input('a'), input('b'), input('c')])
    unsub()

    const { expenses, outbox } = useDataStore.getState()
    expect(created).toHaveLength(3)
    expect(expenses).toHaveLength(4)
    expect(expenses.slice(0, 3).map((e) => e.title)).toEqual(['a', 'b', 'c'])
    expect(expenses[3]?.title).toBe('old')
    expect(new Set(expenses.map((e) => e.id)).size).toBe(4)
    const pending = outbox.filter((o) => o.status === 'pending' && o.entity === 'expense' && o.op === 'create')
    expect(pending).toHaveLength(4)
    expect(scheduleSync).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledTimes(1)
  })

  it('does nothing for an empty list', () => {
    const before = useDataStore.getState()
    expect(before.addExpenses([])).toEqual([])
    expect(useDataStore.getState()).toBe(before)
    expect(scheduleSync).not.toHaveBeenCalled()
  })
})

describe('a new rule', () => {
  afterEach(() => vi.useRealTimers())

  it('starts after today, also when it is added before 9:00', () => {
    vi.useFakeTimers({ now: new Date(2026, 6, 15, 8) })
    const { title, amount, categoryId, paymentMethod } = input('Rent')
    const firstDates = (['daily', 'weekly', 'monthly'] as const).map((frequency) =>
      new Date(useDataStore.getState().addRecurringRule({ title, amount, categoryId, paymentMethod, frequency }).nextRunAt),
    )
    expect(firstDates).toEqual([new Date(2026, 6, 16, 9), new Date(2026, 6, 22, 9), new Date(2026, 7, 15, 9)])

    const { recurringRules, updateRecurringRule } = useDataStore.getState()
    const { id } = recurringRules.at(-1)!
    updateRecurringRule(id, { frequency: 'daily' })
    expect(new Date(useDataStore.getState().recurringRules.find((r) => r.id === id)!.nextRunAt)).toEqual(new Date(2026, 6, 16, 9))
  })
})

describe('a monthly rule', () => {
  afterEach(() => vi.useRealTimers())

  it('keeps the day it was made on, also from a shorter month', () => {
    vi.useFakeTimers({ now: new Date(2027, 0, 31, 10) })
    const { addRecurringRule, updateRecurringRule } = useDataStore.getState()
    const { title, amount, categoryId, paymentMethod } = input('Rent')
    const rule = addRecurringRule({ title, amount, categoryId, paymentMethod, frequency: 'monthly' })
    expect(rule.dayOfMonth).toBe(31)
    expect(new Date(rule.nextRunAt).getDate()).toBe(28)
    const saved = () => useDataStore.getState().recurringRules.find((r) => r.id === rule.id)
    vi.setSystemTime(new Date(2027, 1, 10))
    updateRecurringRule(rule.id, { amount: 200, frequency: 'monthly', interval: 1 }) // as the form sends it
    expect(saved()).toMatchObject({ amount: 200, dayOfMonth: 31, nextRunAt: rule.nextRunAt })
    updateRecurringRule(rule.id, { interval: 2 })
    expect(new Date(saved()!.nextRunAt).getDate()).toBe(28)
    expect(addRecurringRule({ title, amount, categoryId, paymentMethod, frequency: 'weekly' }).dayOfMonth).toBeUndefined()
  })
})

describe('migrateDataStore', () => {
  it('clears lastSyncAt on upgrade from before v2, forcing one full resync', () => {
    const migrated = migrateDataStore({ lastSyncAt: '2026-01-01T00:00:00.000Z', outbox: [] }, 1)
    expect(migrated.lastSyncAt).toBeNull()
  })

  it('keeps lastSyncAt once already on v2 or later', () => {
    const migrated = migrateDataStore({ lastSyncAt: '2026-01-01T00:00:00.000Z', outbox: [] }, 2)
    expect(migrated.lastSyncAt).toBe('2026-01-01T00:00:00.000Z')
  })

  it('still fills in outbox op status, as before', () => {
    const migrated = migrateDataStore({ outbox: [{ opId: 'a', entity: 'expense', op: 'create', payload: {}, ts: '' }] }, 0)
    expect(migrated.outbox[0].status).toBe('pending')
  })
})

describe('addCategory', () => {
  afterEach(() => {
    useDataStore.setState({ categories: DEFAULT_CATEGORIES, outbox: [] })
    vi.clearAllMocks()
  })

  it('sorts a new category after every existing one, not by creation time', () => {
    const first = useDataStore.getState().addCategory({ name: 'Pets', icon: 'dog', color: 'amber' })
    expect(first.sortOrder).toBe(10) // one past the highest default (9)
    const second = useDataStore.getState().addCategory({ name: 'Gifts', icon: 'gift', color: 'rose' })
    expect(second.sortOrder).toBe(11)
  })
})

describe('deleteCategory', () => {
  afterEach(() => {
    useDataStore.setState({ categories: DEFAULT_CATEGORIES, expenses: [], recurringRules: [], outbox: [] })
    vi.clearAllMocks()
  })

  it('reassigns both expenses and recurring rules to Others', () => {
    const { addExpense, addRecurringRule, deleteCategory } = useDataStore.getState()
    const { title, amount, paymentMethod } = input('Netflix')
    const expense = addExpense({ title, amount, categoryId: 'cat-entertainment', occurredAt: new Date().toISOString(), paymentMethod, isRecurring: false })
    const rule = addRecurringRule({ title, amount, categoryId: 'cat-entertainment', paymentMethod, frequency: 'monthly' })

    deleteCategory('cat-entertainment')

    const after = useDataStore.getState()
    expect(after.categories.some((c) => c.id === 'cat-entertainment')).toBe(false)
    expect(after.expenses.find((e) => e.id === expense.id)?.categoryId).toBe(FALLBACK_CATEGORY_ID)
    expect(after.recurringRules.find((r) => r.id === rule.id)?.categoryId).toBe(FALLBACK_CATEGORY_ID)
  })
})

describe('cross-tab sync', () => {
  afterEach(() => {
    useDataStore.setState({ expenses: [], categories: DEFAULT_CATEGORIES, recurringRules: [], budgets: {}, outbox: [] })
    vi.clearAllMocks()
  })

  it('merges another tab\'s write instead of being overwritten by it', () => {
    const mine = useDataStore.getState().addExpense(input('mine'))
    const theirsPayload: ExpenseInput & { id: string; createdAt: string; updatedAt: string } = {
      ...input('theirs'),
      id: 'expense-from-other-tab',
      createdAt: new Date(Date.now() + 1000).toISOString(),
      updatedAt: new Date(Date.now() + 1000).toISOString(),
    }

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'safespend-data',
        newValue: JSON.stringify({
          state: { expenses: [theirsPayload], categories: DEFAULT_CATEGORIES, recurringRules: [], budgets: {} },
          version: 1,
        }),
      }),
    )

    const ids = useDataStore.getState().expenses.map((e) => e.id)
    expect(ids).toEqual(expect.arrayContaining([mine.id, 'expense-from-other-tab']))
  })

  it('keeps the newer side when the same record changed in both tabs', () => {
    const mine = useDataStore.getState().addExpense(input('mine'))
    const staleCopy = { ...useDataStore.getState().expenses[0]!, title: 'stale from other tab', updatedAt: new Date(0).toISOString() }

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'safespend-data',
        newValue: JSON.stringify({
          state: { expenses: [staleCopy], categories: DEFAULT_CATEGORIES, recurringRules: [], budgets: {} },
          version: 1,
        }),
      }),
    )

    expect(useDataStore.getState().expenses.find((e) => e.id === mine.id)?.title).toBe('mine')
  })

  it('ignores a storage event for an unrelated key', () => {
    useDataStore.getState().addExpense(input('mine'))
    const before = useDataStore.getState().expenses

    window.dispatchEvent(new StorageEvent('storage', { key: 'safespend-auth', newValue: '{}' }))

    expect(useDataStore.getState().expenses).toBe(before)
  })
})

describe('storage quota handling', () => {
  afterEach(() => {
    useDataStore.setState({ expenses: [], outbox: [] })
    vi.restoreAllMocks()
    useToastStore.setState({ toasts: [] })
  })

  it('warns the user instead of silently dropping the write', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('quota exceeded', 'QuotaExceededError')
    })

    expect(() => useDataStore.getState().addExpense(input('big import'))).not.toThrow()
    expect(useToastStore.getState().toasts.some((t) => t.variant === 'error')).toBe(true)
  })
})
