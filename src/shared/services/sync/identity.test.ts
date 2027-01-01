import { beforeEach, describe, expect, it, vi } from 'vitest'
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

  it('wipes the ledger when a different account attaches and the user confirms', () => {
    useAuthStore.setState({ lastUserId: 'user-a' })

    expect(prepareForAccount('user-b', () => true)).toBe('wiped')
    expect(useDataStore.getState().expenses).toHaveLength(0)
    expect(useDataStore.getState().outbox).toHaveLength(0)
    // Cleared watermark → the next sync pulls the new account's full ledger.
    expect(useDataStore.getState().lastSyncAt).toBeNull()
    expect(useAuthStore.getState().lastUserId).toBe('user-b')
  })

  it('wipes unbound guest data when logging into an existing account and the user confirms', () => {
    expect(prepareForAccount('user-a', () => true)).toBe('wiped')
    expect(useDataStore.getState().expenses).toHaveLength(0)
    expect(useAuthStore.getState().lastUserId).toBe('user-a')
  })

  it('asks before discarding unsynced local data, passing the unsaved count', () => {
    const confirmLoss = vi.fn().mockReturnValue(true)
    prepareForAccount('user-a', confirmLoss)
    expect(confirmLoss).toHaveBeenCalledWith(1)
  })

  it('leaves everything untouched when the user cancels the wipe', () => {
    useAuthStore.setState({ lastUserId: 'user-a' })

    expect(prepareForAccount('user-b', () => false)).toBe('cancelled')
    expect(useDataStore.getState().expenses).toHaveLength(1)
    expect(useDataStore.getState().outbox).toHaveLength(1)
    expect(useDataStore.getState().lastSyncAt).toBe('2026-09-01T11:00:00.000Z')
    // Not attached — the caller must not proceed to setSession.
    expect(useAuthStore.getState().lastUserId).toBe('user-a')
  })

  it('does not ask when there is nothing unsynced to lose', () => {
    useDataStore.setState({ outbox: [] })
    const confirmLoss = vi.fn()

    expect(prepareForAccount('user-b', confirmLoss)).toBe('wiped')
    expect(confirmLoss).not.toHaveBeenCalled()
  })

  it('keeps the ledger when the same account comes back', () => {
    useAuthStore.setState({ lastUserId: 'user-a' })

    expect(prepareForAccount('user-a', () => true)).toBe('kept')
    expect(useDataStore.getState().expenses).toHaveLength(1)
    // Undrained work survives a logout/login round-trip.
    expect(useDataStore.getState().outbox).toHaveLength(1)
    expect(useDataStore.getState().lastSyncAt).toBe('2026-09-01T11:00:00.000Z')
  })

  it('keeps the ledger on guest upgrade — the server just imported it, without asking', () => {
    const confirmLoss = vi.fn()

    expect(prepareForAccount('user-new', confirmLoss, { guestUpgrade: true })).toBe('kept')
    expect(useDataStore.getState().expenses).toHaveLength(1)
    expect(useAuthStore.getState().lastUserId).toBe('user-new')
    expect(confirmLoss).not.toHaveBeenCalled()
  })
})
