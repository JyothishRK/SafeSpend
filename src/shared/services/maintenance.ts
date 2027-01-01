/**
 * Maintenance status (docs/08-MAINTENANCE.md). The web app's own host serves /status.json, so this works
 * while the API is down. Someone who has the app open keeps using it on their device: only syncing pauses.
 */
const CHECK_EVERY_MS = 60_000
const TIMEOUT_MS = 8_000

let on = false
const listeners = new Set<() => void>()

export const isMaintenance = () => on

/** Calls back when maintenance starts and when it ends. */
export function subscribeMaintenance(cb: () => void): () => void {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

let checking: Promise<void> | null = null

/** One request at a time. Without a clear answer (offline, an older deploy) the last one stands. */
export function checkMaintenance(): Promise<void> {
  checking ??= readStatus()
    .then((next) => {
      if (next === undefined || next === on) return
      on = next
      listeners.forEach((cb) => cb())
    })
    .finally(() => {
      checking = null
    })
  return checking
}

async function readStatus(): Promise<boolean | undefined> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS)
  try {
    const res = await fetch('/status.json', { cache: 'no-store', signal: abort.signal })
    const body = (await res.json()) as { maintenance?: unknown } | null
    return res.ok && typeof body?.maintenance === 'boolean' ? body.maintenance : undefined
  } catch {
    return undefined
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Asks at the start, when the app comes back into view, and each minute during maintenance, so that the
 * app opens again by itself. A failed API call asks too (api/client.ts).
 */
export function watchMaintenance(): () => void {
  const check = () => {
    if (document.visibilityState === 'visible') void checkMaintenance()
  }
  const timer = setInterval(() => {
    if (on) check()
  }, CHECK_EVERY_MS)
  document.addEventListener('visibilitychange', check)
  window.addEventListener('online', check)
  void checkMaintenance()
  return () => {
    clearInterval(timer)
    document.removeEventListener('visibilitychange', check)
    window.removeEventListener('online', check)
  }
}
