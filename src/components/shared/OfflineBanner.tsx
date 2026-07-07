import { CloudOff } from 'lucide-react'
import { useOnlineStatus } from '@/hooks/useOnlineStatus'

export function OfflineBanner() {
  const online = useOnlineStatus()
  if (online) return null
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
