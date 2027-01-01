import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { countParked, countPending, getSyncStatusSnapshot, scheduleSync, syncWithServer, waitForSyncToSettle } from './outbox'
import { syncApi } from '@/shared/services/api/endpoints'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import type { OutboxOp, User } from '@/types'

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

  it('pushes the outbox in sequential chunks of 25', async () => {
    useDataStore.setState({
      outbox: Array.from({ length: 60 }, (_, i) => op(`o${i}`)),
    })
    pushBatch.mockImplementation(async (ops) => ops.map((o) => ({ opId: o.opId, ok: true })))

    await syncWithServer()

    expect(pushBatch.mock.calls.map((c) => c[0].length)).toEqual([25, 25, 10])
    expect(pushBatch.mock.calls[0][0][0].opId).toBe('o0')
    expect(pushBatch.mock.calls[2][0][0].opId).toBe('o50')
    expect(useDataStore.getState().outbox).toHaveLength(0)
  })

  it('keeps cleared chunks, stops, still pulls when a later chunk fails', async () => {
    useDataStore.setState({
      outbox: Array.from({ length: 60 }, (_, i) => op(`o${i}`)),
    })
    pushBatch
      .mockImplementationOnce(async (ops) => ops.map((o) => ({ opId: o.opId, ok: true })))
      .mockRejectedValueOnce(new Error('500'))

    await syncWithServer()

    expect(pushBatch).toHaveBeenCalledTimes(2)
    expect(useDataStore.getState().outbox).toHaveLength(35)
    expect(pull).toHaveBeenCalled()
    expect(getSyncStatusSnapshot().lastError).toBe('server')
  })

  it('still merges unrelated remote rows when the push rejects', async () => {
    useDataStore.setState({ outbox: [op('a')], expenses: [] })
    pushBatch.mockRejectedValue(new Error('500'))
    pull.mockResolvedValue({ ...emptyPull, expenses: [remoteExpense('r1')] })

    await syncWithServer()

    expect(useDataStore.getState().expenses.map((e) => e.id)).toEqual(['r1'])
    expect(getSyncStatusSnapshot().lastError).toBe('server')
  })
})

const user = (id: string): User => ({ id, name: 'A', email: `${id}@b.c` })

describe('outbox drain — session changes mid-flight', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    Object.defineProperty(navigator, 'onLine', { value: true, configurable: true })
    useAuthStore.setState({ mode: 'authenticated', user: user('u1'), accessToken: 'token-u1' })
    useDataStore.setState({ outbox: [], expenses: [], lastSyncAt: null })
    pull.mockResolvedValue(emptyPull)
  })

  it('does not apply push results once the account changes mid-request', async () => {
    useDataStore.setState({ outbox: [op('a')] })
    pushBatch.mockImplementation(async (ops) => {
      // Someone signed out (or in as someone else) while this request was in flight.
      useAuthStore.setState({ mode: 'guest', user: null, accessToken: null })
      return ops.map((o) => ({ opId: o.opId, ok: true }))
    })

    await syncWithServer()

    // The op is still queued — these results were not this session's to apply.
    expect(useDataStore.getState().outbox.map((o) => o.opId)).toEqual(['a'])
    expect(pull).not.toHaveBeenCalled()
  })

  it('does not merge a pull response once a different account is now signed in', async () => {
    pull.mockImplementation(async () => {
      useAuthStore.setState({ mode: 'authenticated', user: user('u2'), accessToken: 'token-u2' })
      return { ...emptyPull, expenses: [remoteExpense('from-u1')] }
    })

    await syncWithServer()

    expect(useDataStore.getState().expenses).toHaveLength(0)
  })

  it('binds the outgoing request to the token the sync started with', async () => {
    pushBatch.mockResolvedValue([])
    useDataStore.setState({ outbox: [op('a')] })

    await syncWithServer()

    expect(pushBatch).toHaveBeenCalledWith(expect.anything(), 'token-u1')
    expect(pull).toHaveBeenCalledWith(null, 'token-u1')
  })

  it('clears the syncing flag even when the session moved on before the drain finished', async () => {
    pull.mockImplementation(async () => {
      useAuthStore.setState({ mode: 'guest', user: null, accessToken: null })
      return emptyPull
    })

    await syncWithServer()

    expect(getSyncStatusSnapshot().syncing).toBe(false)
  })

  it('lets logOut wait for an in-flight sync instead of racing it', async () => {
    let resolvePull!: (v: typeof emptyPull) => void
    pull.mockReturnValue(new Promise((resolve) => (resolvePull = resolve)))

    const syncPromise = syncWithServer()
    let settled = false
    const waitPromise = waitForSyncToSettle(2000).then(() => {
      settled = true
    })

    expect(settled).toBe(false)
    resolvePull(emptyPull)
    await syncPromise
    await waitPromise
    expect(settled).toBe(true)
  })

  it('resolves waitForSyncToSettle immediately when nothing is running', async () => {
    await expect(waitForSyncToSettle(10)).resolves.toBeUndefined()
  })
})

function remoteExpense(id: string, over: Record<string, unknown> = {}) {
  return {
    id,
    amount: 500,
    title: 'remote',
    note: null,
    categoryId: 'c',
    occurredAt: '2026-01-01T00:00:00.000Z',
    paymentMethod: 'cash',
    merchant: null,
    location: null,
    isRecurring: false,
    recurringRuleId: null,
    createdAt: '',
    updatedAt: '2026-02-01T00:00:00.000Z',
    deletedAt: null,
    ...over,
  } as never
}

describe('mergeRemote with un-pushed ops', () => {
  const local = { id: 'e1', title: 'local', amount: 1 } as never
  const snap = (over: Record<string, unknown>) => ({ ...emptyPull, ...over })

  beforeEach(() => {
    useDataStore.setState({ expenses: [local], outbox: [], lastSyncAt: 'old' })
  })

  it('keeps a local expense with a pending update when remote is newer or deleted', () => {
    useDataStore.setState({
      outbox: [op('u', { op: 'update', payload: { id: 'e1' } })],
    })
    useDataStore.getState().mergeRemote(snap({ expenses: [remoteExpense('e1')] }))
    expect(useDataStore.getState().expenses[0].title).toBe('local')
    useDataStore.getState().mergeRemote(snap({ expenses: [remoteExpense('e1', { deletedAt: 'x' })] }))
    expect(useDataStore.getState().expenses).toHaveLength(1)
  })

  it('protects categories and rules with pending ops', () => {
    useDataStore.setState({
      categories: [{ id: 'k1', name: 'mine' } as never],
      recurringRules: [{ id: 'r1', title: 'mine', nextRunAt: '' } as never],
      outbox: [
        op('c', { entity: 'category', op: 'update', payload: { id: 'k1' } }),
        op('r', {
          entity: 'recurringRule',
          op: 'update',
          payload: { id: 'r1' },
        }),
      ],
    })
    useDataStore.getState().mergeRemote(
      snap({
        categories: [
          {
            id: 'k1',
            name: 'theirs',
            icon: '',
            color: '',
            isDefault: false,
            sortOrder: 0,
            deletedAt: 'x',
          },
        ],
        recurringRules: [{ id: 'r1', title: 'theirs', nextRunAt: '', deletedAt: 'x' }],
      }),
    )
    expect(useDataStore.getState().categories[0].name).toBe('mine')
    expect(useDataStore.getState().recurringRules[0].title).toBe('mine')
  })

  it('does not let a parked op protect a row', () => {
    useDataStore.setState({
      outbox: [op('u', { payload: { id: 'e1' }, status: 'parked' })],
    })
    useDataStore.getState().mergeRemote(snap({ expenses: [remoteExpense('e1')] }))
    expect(useDataStore.getState().expenses[0].title).toBe('remote')
  })

  it('holds lastSyncAt when something was skipped, advances otherwise', () => {
    useDataStore.setState({ outbox: [op('u', { payload: { id: 'e1' } })] })
    useDataStore.getState().mergeRemote(snap({ expenses: [remoteExpense('e1')] }))
    expect(useDataStore.getState().lastSyncAt).toBe('old')
    useDataStore.setState({ outbox: [] })
    useDataStore.getState().mergeRemote(snap({ expenses: [remoteExpense('e1')] }))
    expect(useDataStore.getState().lastSyncAt).toBe(emptyPull.serverTime)
  })
})
