/**
 * Offline-first sync engine (docs/03 §6).
 *
 * Mutations always land in the local store first and append an operation to
 * the outbox. This module drains the outbox against the API whenever the app
 * is online AND authenticated AND remote mode is active. In local/guest mode
 * it is dormant — the queue simply accumulates until an account exists.
 */
import { toWire } from '@/shared/lib/amount'
import { isApiEnabled } from '@/shared/services/api/client'
import { isMaintenance, subscribeMaintenance } from '@/shared/services/maintenance'
import { syncApi } from '@/shared/services/api/endpoints'
import { pushSettings } from '@/shared/services/sync/settings'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import type { OutboxOp } from '@/types'

type SyncError = 'network' | 'server' | null

export interface SyncStatus {
  syncing: boolean
  lastError: SyncError
  /** True for a moment after a clean drain so the badge can flash "Synced". */
  justSynced: boolean
}

/** Coalesce the burst of mutations a single user action can produce. */
const SYNC_DEBOUNCE_MS = 300
const SYNCED_FLASH_MS = 1500

let status: SyncStatus = { syncing: false, lastError: null, justSynced: false }
const listeners = new Set<() => void>()

function setSyncStatus(next: Partial<SyncStatus>) {
  status = { ...status, ...next }
  for (const cb of listeners) cb()
}

/** Subscribe to sync status changes (useSyncExternalStore idiom, see useOnlineStatus). */
export function subscribeSyncStatus(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/** Snapshot of current sync status for useSyncExternalStore. Reference is stable between changes. */
export function getSyncStatusSnapshot(): SyncStatus {
  return status
}

export const countPending = (outbox: OutboxOp[]) =>
  outbox.filter((o) => o.status !== 'parked').length

export const countParked = (outbox: OutboxOp[]) =>
  outbox.filter((o) => o.status === 'parked').length

export const getPendingCount = () => countPending(useDataStore.getState().outbox)

export const getParkedCount = () => countParked(useDataStore.getState().outbox)

/**
 * Poison ops: the server rejected the payload itself, so replaying it will
 * fail identically forever. The batch endpoint always answers HTTP 200 with
 * per-op outcomes, so classification is on the error string. Network / 5xx /
 * 401 failures reject the whole request instead and stay retryable.
 */
const NON_RETRYABLE =
  /validation|category not found|id conflict|zod|invalid|failed parse|required|aren't allowed|must be|cannot be|unique constraint/i

function isPoison(error: string | undefined): boolean {
  return Boolean(error && NON_RETRYABLE.test(error))
}

let flashTimer: ReturnType<typeof setTimeout> | null = null

function flashSynced() {
  if (flashTimer) clearTimeout(flashTimer)
  setSyncStatus({ justSynced: true })
  flashTimer = setTimeout(() => {
    flashTimer = null
    setSyncStatus({ justSynced: false })
  }, SYNCED_FLASH_MS)
}

/** Keep each request well under the server's per-batch cap and request timeout. */
const PUSH_CHUNK = 25

/**
 * The app keeps one `amount` number, which can carry a third decimal as a tenth of a minor unit
 * (125.5). The wire format the server expects is the whole minor units plus the full thousandths,
 * so that a server from before the third decimal, reading `amount` alone, still gets the right value.
 */
function toWirePayload(payload: unknown): unknown {
  if (!payload || typeof payload !== 'object' || typeof (payload as { amount?: unknown }).amount !== 'number') {
    return payload
  }
  return { ...payload, ...toWire((payload as { amount: number }).amount) }
}

/**
 * Bound to the account a sync started under: `isCurrent` is checked after every
 * await, and `accessToken` is sent explicitly instead of letting the request
 * interceptor read whatever token is live *when the request goes out* — both
 * guard against the session moving on (sign-out, sign-in as someone else)
 * mid-drain, which would otherwise write one account's rows under another's.
 */
async function pushOutbox(accessToken: string | undefined, isCurrent: () => boolean): Promise<void> {
  const { outbox, clearOutbox, parkOutbox } = useDataStore.getState()
  const pending = outbox.filter((o) => o.status !== 'parked')

  // Sequential: ops are order-dependent. A throw leaves the remaining chunks queued.
  for (let i = 0; i < pending.length; i += PUSH_CHUNK) {
    const chunk = pending.slice(i, i + PUSH_CHUNK).map((op) => ({ ...op, payload: toWirePayload(op.payload) }))
    const results = accessToken ? await syncApi.pushBatch(chunk, accessToken) : await syncApi.pushBatch(chunk)
    // The session moved on while this request was in flight — these results
    // are no longer ours to apply, and nothing further should be pushed.
    if (!isCurrent()) return
    const done: string[] = []
    // Grouped by reason so Sync issues can explain each parked op.
    const poisoned = new Map<string, string[]>()
    for (const r of results) {
      if (r.ok) {
        done.push(r.opId)
      } else if (isPoison(r.error)) {
        const reason = r.error ?? 'failed'
        poisoned.set(reason, [...(poisoned.get(reason) ?? []), r.opId])
      }
    }
    if (done.length > 0) clearOutbox(done)
    for (const [reason, opIds] of poisoned) parkOutbox(opIds, reason)
  }
}

async function pullRemote(accessToken: string | undefined, isCurrent: () => boolean): Promise<void> {
  const { lastSyncAt, mergeRemote } = useDataStore.getState()
  const remote = accessToken ? await syncApi.pull(lastSyncAt, accessToken) : await syncApi.pull(lastSyncAt)
  // Same guard as pushOutbox: a pull that started under one account must not
  // land in the store once another account (or a guest) is the active one.
  if (!isCurrent()) return
  mergeRemote(remote)
  useSettingsStore.getState().adoptCurrency(remote.settings?.currency)
}

/** Mutations that landed mid-drain get one more pass once it finishes. */
let trailingSync = false
let debounceTimer: ReturnType<typeof setTimeout> | null = null

/** The run currently in flight, if any — awaited by `waitForSyncToSettle`. */
let syncRun: Promise<void> | null = null

/**
 * Full sync cycle (docs/02 §Sync): replay outbox first, then delta-pull and
 * LWW-merge server rows into the local store.
 */
export async function syncWithServer(): Promise<void> {
  if (!isApiEnabled || status.syncing || !navigator.onLine || isMaintenance()) return
  const auth = useAuthStore.getState()
  if (auth.mode !== 'authenticated') return

  // Captured once, up front: if the signed-in account changes partway through
  // (sign-out, sign-in as someone else), this run must stop touching the
  // store rather than keep writing under the account it started with.
  const sessionUserId = auth.user?.id
  const sessionToken = auth.accessToken ?? undefined
  const isCurrent = () => {
    const a = useAuthStore.getState()
    return a.mode === 'authenticated' && a.user?.id === sessionUserId
  }

  setSyncStatus({ syncing: true })
  syncRun = (async () => {
    try {
      // A failed push must not block the pull; the error is re-thrown after it.
      let pushErr: unknown
      try {
        await pushOutbox(sessionToken, isCurrent)
      } catch (e) {
        pushErr = e
      }
      if (!isCurrent()) return
      // Expenses matter more. What was not saved goes with the next sync.
      await pushSettings().catch(() => {})
      if (!isCurrent()) return
      await pullRemote(sessionToken, isCurrent)
      if (!isCurrent()) return
      if (pushErr) throw pushErr
      setSyncStatus({ syncing: false, lastError: null })
      if (getPendingCount() === 0) flashSynced()
    } catch (err) {
      if (!isCurrent()) return
      // network/server failure — outbox retained for retry on next trigger
      const isNetworkError =
        !navigator.onLine || err instanceof TypeError || (err as { name?: string })?.name === 'AbortError'
      setSyncStatus({ syncing: false, lastError: isNetworkError ? 'network' : 'server' })
    } finally {
      // The account moved on before any of the branches above could clear
      // the flag themselves — clear it now so the new session isn't stuck.
      if (!isCurrent()) setSyncStatus({ syncing: false })
      if (trailingSync) {
        trailingSync = false
        scheduleSync()
      }
    }
  })()
  try {
    await syncRun
  } finally {
    syncRun = null
  }
}

/**
 * Waits for a sync already in flight to settle, so a caller about to clear
 * the store (sign-out) doesn't race it. Resolves at once if nothing is
 * running, and after `timeoutMs` regardless — the in-flight run's own
 * identity check still protects the store even if this times out first.
 */
export function waitForSyncToSettle(timeoutMs = 5000): Promise<void> {
  if (!syncRun) return Promise.resolve()
  return Promise.race([syncRun.catch(() => {}), new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))])
}

/**
 * Sync-after-mutation trigger. Debounced so logging an expense (or a recurring
 * rule materializing several) costs one request, and re-armed if mutations
 * arrive while a drain is already in flight.
 */
export function scheduleSync(): void {
  if (!isApiEnabled || !navigator.onLine) return
  if (useAuthStore.getState().mode !== 'authenticated') return
  if (status.syncing) {
    trailingSync = true
    return
  }
  if (debounceTimer) clearTimeout(debounceTimer)
  debounceTimer = setTimeout(() => {
    debounceTimer = null
    void syncWithServer()
  }, SYNC_DEBOUNCE_MS)
}

/** Un-park an op and try again — used by Profile → Sync issues. */
export function retryParkedOp(opId: string): void {
  useDataStore.getState().retryParked(opId)
  void syncWithServer()
}

/** @deprecated alias — use syncWithServer */
export const drainOutbox = syncWithServer

/** Wire up sync triggers: connectivity restored, tab refocus, login. */
export function initSync() {
  window.addEventListener('online', () => void syncWithServer())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncWithServer()
  })
  subscribeMaintenance(() => void syncWithServer())
  useAuthStore.subscribe((s, prev) => {
    if (s.mode === 'authenticated' && prev.mode !== 'authenticated') void syncWithServer()
  })
  void syncWithServer()
}
