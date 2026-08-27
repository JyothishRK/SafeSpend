import { AlertCircle, Loader2 } from 'lucide-react'
import { useSyncExternalStore } from 'react'
import { getSyncStatusSnapshot, subscribeSyncStatus } from '@/shared/services/sync/outbox'
import { useDataStore } from '@/shared/stores/useDataStore'

export function SyncBadge() {
  const { syncing, lastError } = useSyncExternalStore(subscribeSyncStatus, getSyncStatusSnapshot)
  const pending = useDataStore((s) => s.outbox.length)

  if (syncing) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-1.5 py-1 text-[12px] font-medium text-muted-foreground"
      >
        <Loader2 className="size-3 animate-spin" />
        Syncing…
      </div>
    )
  }

  if (lastError) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-1.5 py-1 text-[12px] font-medium text-warning"
      >
        <AlertCircle className="size-3" />
        Couldn't sync — will retry
      </div>
    )
  }

  if (pending > 0 && !navigator.onLine) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-1.5 py-1 text-[12px] font-medium text-muted-foreground"
      >
        <span className="size-1.5 rounded-full bg-muted-foreground" />
        {pending} {pending === 1 ? 'change' : 'changes'} will sync when you're back online
      </div>
    )
  }

  // synced, nothing pending, no error — nothing to report
  return null
}
