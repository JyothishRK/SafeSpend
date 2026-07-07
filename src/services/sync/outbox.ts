/**
 * Offline-first sync engine (docs/03 §6).
 *
 * Mutations always land in the local store first and append an operation to
 * the outbox. This module drains the outbox against the API whenever the app
 * is online AND authenticated AND remote mode is active. In local/guest mode
 * it is dormant — the queue simply accumulates until an account exists.
 */
import { isApiEnabled } from '@/services/api/client'
import { syncApi } from '@/services/api/endpoints'
import { useAuthStore } from '@/stores/useAuthStore'
import { useDataStore } from '@/stores/useDataStore'

let syncing = false

async function pushOutbox(): Promise<void> {
  const { outbox, clearOutbox } = useDataStore.getState()
  if (outbox.length === 0) return
  const results = await syncApi.pushBatch(outbox)
  clearOutbox(results.filter((r) => r.ok).map((r) => r.opId))
}

async function pullRemote(): Promise<void> {
  const { lastSyncAt, mergeRemote } = useDataStore.getState()
  const remote = await syncApi.pull(lastSyncAt)
  mergeRemote(remote)
}

/**
 * Full sync cycle (docs/02 §Sync): replay outbox first, then delta-pull and
 * LWW-merge server rows into the local store.
 */
export async function syncWithServer(): Promise<void> {
  if (!isApiEnabled || syncing || !navigator.onLine) return
  if (useAuthStore.getState().mode !== 'authenticated') return

  syncing = true
  try {
    await pushOutbox()
    await pullRemote()
  } catch {
    // network/server failure — outbox retained for retry on next trigger
  } finally {
    syncing = false
  }
}

/** @deprecated alias — use syncWithServer */
export const drainOutbox = syncWithServer

/** Wire up sync triggers: connectivity restored, tab refocus, login. */
export function initSync() {
  window.addEventListener('online', () => void syncWithServer())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncWithServer()
  })
  useAuthStore.subscribe((s, prev) => {
    if (s.mode === 'authenticated' && prev.mode !== 'authenticated') void syncWithServer()
  })
  void syncWithServer()
}
