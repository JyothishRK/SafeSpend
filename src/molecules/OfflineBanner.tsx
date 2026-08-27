import { CloudOff, Loader2 } from 'lucide-react'
import { useOnlineStatus } from '@/molecules/useOnlineStatus'
import { useServerWaking } from '@/molecules/useServerWaking'

export function OfflineBanner() {
  const online = useOnlineStatus()
  const waking = useServerWaking()

  if (!online) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 bg-warning/15 px-4 py-1.5 text-[12px] font-medium text-warning"
      >
        <CloudOff className="size-3.5" />
        You're offline — everything still works, changes are saved on this device
      </div>
    )
  }

  if (waking) {
    return (
      <div
        role="status"
        className="flex items-center justify-center gap-2 bg-warning/15 px-4 py-1.5 text-[12px] font-medium text-warning"
      >
        <Loader2 className="size-3.5 animate-spin" />
        Waking up the server — this can take up to 30s
      </div>
    )
  }

  return null
}
