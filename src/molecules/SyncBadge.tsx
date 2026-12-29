import { AlertCircle, Check, Loader2 } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { Link } from 'react-router-dom'
import {
  countParked,
  countPending,
  getSyncStatusSnapshot,
  subscribeSyncStatus,
  syncWithServer,
} from '@/shared/services/sync/outbox'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'

const ROW = 'flex items-center justify-center gap-1.5 py-1 text-[12px] font-medium'

export function SyncBadge() {
  const { syncing, lastError, justSynced } = useSyncExternalStore(
    subscribeSyncStatus,
    getSyncStatusSnapshot,
  )
  const pending = useDataStore((s) => countPending(s.outbox))
  const parked = useDataStore((s) => countParked(s.outbox))
  const isGuest = useAuthStore((s) => s.mode === 'guest')

  // Guests have no server to sync to — the "Not backed up" banner already
  // covers this, so don't also show a pending-changes count that never clears.
  if (isGuest) return null

  // Parked ops need a human — they never clear on their own.
  if (parked > 0) {
    return (
      <div role="status" className={`${ROW} text-warning`}>
        <AlertCircle className="size-3" />
        <Link to="/profile" className="underline underline-offset-2">
          {parked} sync {parked === 1 ? 'issue' : 'issues'} — review in Profile
        </Link>
      </div>
    )
  }

  if (syncing) {
    return (
      <div role="status" className={`${ROW} text-muted-foreground`}>
        <Loader2 className="size-3 animate-spin" />
        Syncing…
      </div>
    )
  }

  if (lastError) {
    return (
      <div role="status" className={`${ROW} text-warning`}>
        <AlertCircle className="size-3" />
        <button
          type="button"
          onClick={() => void syncWithServer()}
          className="underline underline-offset-2"
        >
          Couldn't sync — tap to retry
        </button>
      </div>
    )
  }

  if (pending > 0) {
    return (
      <div role="status" className={`${ROW} text-muted-foreground`}>
        <span className="size-1.5 rounded-full bg-muted-foreground" />
        {navigator.onLine
          ? `${pending} ${pending === 1 ? 'change' : 'changes'} pending`
          : `${pending} ${pending === 1 ? 'change' : 'changes'} will sync when you're back online`}
      </div>
    )
  }

  // Brief confirmation that the ledger reached the server, then back to quiet.
  if (justSynced) {
    return (
      <div role="status" className={`${ROW} text-muted-foreground`}>
        <Check className="size-3" />
        Synced
      </div>
    )
  }

  return null
}
