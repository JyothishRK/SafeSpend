import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { countParked, countPending, scheduleSync, syncWithServer } from './outbox'
import { syncApi } from '@/shared/services/api/endpoints'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import type { OutboxOp } from '@/types'

// Remote mode is a build-time flag; force it on so the drain isn't dormant.
vi.mock('@/shared/services/api/client', () => ({ isApiEnabled: true }))
vi.mock('@/shared/services/api/endpoints', () => ({
  syncApi: { pushBatch: vi.fn(), pull: vi.fn() },
}))

const pushBatch = vi.mocked(syncApi.pushBatch)
const pull = vi.mocked(syncApi.pull)

function op(opId: string, overrides: Partial<OutboxOp> = {}): OutboxOp {
  return { opId, entity: 'expense', op: 'create', payload: {}, ts: '', status: 'pending', ...overrides }
}

const emptyPull = {
  expenses: [],
  categories: [],
  budgets: [],
  recurringRules: [],
  serverTime: '2026-09-26T00:00:00.000Z',
}

describe('outbox drain', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    useAuthStore.setState({ mode: 'authenticated' })
    useDataStore.setState({ outbox: [], lastSyncAt: null })
    pull.mockResolvedValue(emptyPull)
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('parks ops the server rejected as invalid and clears the ones that landed', async () => {
    useDataStore.setState({ outbox: [op('good'), op('bad')] })
    pushBatch.mockResolvedValue([
      { opId: 'good', ok: true },
      { opId: 'bad', ok: false, error: 'Category not found' },
    ])

    await syncWithServer()

    const { outbox } = useDataStore.getState()
    expect(outbox.map((o) => o.opId)).toEqual(['bad'])
    expect(outbox[0].status).toBe('parked')
    expect(outbox[0].error).toBe('Category not found')
  })

  it('leaves ops that failed for a retryable reason in the queue', async () => {
    useDataStore.setState({ outbox: [op('flaky')] })
    pushBatch.mockResolvedValue([{ opId: 'flaky', ok: false, error: 'failed' }])

    await syncWithServer()

    const { outbox } = useDataStore.getState()
    expect(outbox).toHaveLength(1)
    expect(outbox[0].status).toBe('pending')
  })

  it('skips parked ops on the next drain', async () => {
    useDataStore.setState({ outbox: [op('parked', { status: 'parked' }), op('fresh')] })
    pushBatch.mockResolvedValue([{ opId: 'fresh', ok: true }])

    await syncWithServer()

    expect(pushBatch).toHaveBeenCalledWith([expect.objectContaining({ opId: 'fresh' })])
    expect(useDataStore.getState().outbox.map((o) => o.opId)).toEqual(['parked'])
  })

  it('does not call the API at all when every op is parked', async () => {
    useDataStore.setState({ outbox: [op('parked', { status: 'parked' })] })

    await syncWithServer()

    expect(pushBatch).not.toHaveBeenCalled()
    expect(pull).toHaveBeenCalled()
  })

  it('counts pending and parked ops separately', () => {
    const outbox = [op('a'), op('b'), op('c', { status: 'parked' })]
    expect(countPending(outbox)).toBe(2)
    expect(countParked(outbox)).toBe(1)
  })

  it('coalesces a burst of mutations into one drain', async () => {
    vi.useFakeTimers()
    useDataStore.setState({ outbox: [op('a')] })
    pushBatch.mockResolvedValue([{ opId: 'a', ok: true }])

    scheduleSync()
    scheduleSync()
    scheduleSync()
    expect(pushBatch).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(300)
    expect(pushBatch).toHaveBeenCalledTimes(1)
  })

  it('stays dormant for guests', async () => {
    useAuthStore.setState({ mode: 'guest' })
    useDataStore.setState({ outbox: [op('a')] })

    await syncWithServer()

    expect(pushBatch).not.toHaveBeenCalled()
    expect(useDataStore.getState().outbox).toHaveLength(1)
  })
})
