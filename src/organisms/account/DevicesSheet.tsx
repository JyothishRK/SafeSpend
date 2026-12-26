import { formatDistanceToNow } from 'date-fns'
import { MonitorSmartphone, Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/atoms/button'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { Skeleton } from '@/atoms/skeleton'
import { apiErrorMessage } from '@/shared/services/api/client'
import { meApi, type AccountSession } from '@/shared/services/api/endpoints'
import { toast } from '@/shared/stores/useToastStore'
import { sessionLabel } from './sessionLabel'

function DeviceList() {
  const [sessions, setSessions] = useState<AccountSession[] | null>(null)
  const [error, setError] = useState('')
  const [removing, setRemoving] = useState('')

  useEffect(() => {
    let cancelled = false
    meApi.sessions().then(
      (list) => !cancelled && setSessions(list),
      (err: unknown) => !cancelled && setError(apiErrorMessage(err)),
    )
    return () => {
      cancelled = true
    }
  }, [])

  const remove = async (session: AccountSession) => {
    setRemoving(session.id)
    try {
      await meApi.endSession(session.id)
      setSessions((list) => list?.filter((s) => s.id !== session.id) ?? null)
      toast(`${sessionLabel(session)} signed out`, 'success')
    } catch (err) {
      toast(apiErrorMessage(err), 'error')
    } finally {
      setRemoving('')
    }
  }

  if (error)
    return (
      <p role="alert" className="py-4 text-[14px] text-destructive">
        {error}
      </p>
    )
  if (!sessions) return <Skeleton className="mt-2 h-28 rounded-card" />

  return (
    <div className="pt-2">
      <ul className="border-t border-border">
        {sessions.map((s) => {
          const label = sessionLabel(s)
          const Icon = label === 'Claude' ? Sparkles : MonitorSmartphone
          return (
            <li key={s.id} className="flex min-h-14 items-center gap-3 border-b border-border py-2.5">
              <Icon className="size-5 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-medium">{label}</span>
                <span className="block truncate text-[12px] text-muted-foreground">
                  {s.current ? 'This device' : `Active ${formatDistanceToNow(new Date(s.lastSeenAt), { addSuffix: true })}`}
                </span>
              </span>
              {!s.current && (
                <Button
                  variant="secondary"
                  className="px-3.5 text-[13px]"
                  disabled={removing === s.id}
                  onClick={() => void remove(s)}
                  aria-label={`Sign out ${label}`}
                >
                  Sign out
                </Button>
              )}
            </li>
          )
        })}
      </ul>
      <p className="mt-4 text-[13px] leading-relaxed text-muted-foreground">
        Don't recognise one? Sign it out, then change your password.
      </p>
    </div>
  )
}

export function DevicesSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Devices and connected apps">{open && <DeviceList />}</SheetContent>
    </Sheet>
  )
}
