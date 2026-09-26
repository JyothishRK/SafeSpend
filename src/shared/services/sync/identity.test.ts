import { beforeEach, describe, expect, it } from 'vitest'
import { prepareForAccount } from './identity'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import type { Expense } from '@/types'

const expense: Expense = {
  id: 'e1',
  amount: 100,
  title: 'Chai',
  categoryId: 'cat-food',
  occurredAt: '2026-09-01T10:00:00.000Z',
  paymentMethod: 'cash',
  isRecurring: false,
  createdAt: '2026-09-01T10:00:00.000Z',
  updatedAt: '2026-09-01T10:00:00.000Z',
}

function seedLedger() {
  useDataStore.setState({
    expenses: [expense],
    outbox: [{ opId: 'o1', entity: 'expense', op: 'create', payload: expense, ts: '' }],
    lastSyncAt: '2026-09-01T11:00:00.000Z',
  })
}

describe('prepareForAccount', () => {
  beforeEach(() => {
    useAuthStore.setState({ lastUserId: null })
    seedLedger()
  })

  it('wipes the ledger when a different account attaches', () => {
    useAuthStore.setState({ lastUserId: 'user-a' })

    expect(prepareForAccount('user-b')).toBe(true)
    expect(useDataStore.getState().expenses).toHaveLength(0)
    expect(useDataStore.getState().outbox).toHaveLength(0)
    // Cleared watermark → the next sync pulls the new account's full ledger.
    expect(useDataStore.getState().lastSyncAt).toBeNull()
    expect(useAuthStore.getState().lastUserId).toBe('user-b')
  })

  it('wipes unbound guest data when logging into an existing account', () => {
    expect(prepareForAccount('user-a')).toBe(true)
    expect(useDataStore.getState().expenses).toHaveLength(0)
    expect(useAuthStore.getState().lastUserId).toBe('user-a')
  })

  it('keeps the ledger when the same account comes back', () => {
    useAuthStore.setState({ lastUserId: 'user-a' })

    expect(prepareForAccount('user-a')).toBe(false)
    expect(useDataStore.getState().expenses).toHaveLength(1)
    // Undrained work survives a logout/login round-trip.
    expect(useDataStore.getState().outbox).toHaveLength(1)
    expect(useDataStore.getState().lastSyncAt).toBe('2026-09-01T11:00:00.000Z')
  })

  it('keeps the ledger on guest upgrade — the server just imported it', () => {
    expect(prepareForAccount('user-new', { guestUpgrade: true })).toBe(false)
    expect(useDataStore.getState().expenses).toHaveLength(1)
    expect(useAuthStore.getState().lastUserId).toBe('user-new')
  })
})
