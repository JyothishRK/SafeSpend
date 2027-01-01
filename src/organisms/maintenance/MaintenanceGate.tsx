import type { ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/atoms/button'
import { useMaintenance } from '@/molecules/useMaintenance'
import { confirmUnsavedLoss, startAsGuest } from '@/shared/services/sync/identity'
import { useAuthStore } from '@/shared/stores/useAuthStore'

/**
 * Around the pages of people who are not in the app yet: during maintenance they see this screen, and the
 * page they came for once it is over. The budget itself works without the server, so guests can start.
 */
export function MaintenanceGate({ children }: { children: ReactNode }) {
  const maintenance = useMaintenance()
  const anonymous = useAuthStore((s) => s.mode === 'anonymous')
  const navigate = useNavigate()

  if (!maintenance) return children

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pt-16 pb-10">
      <div className="flex-1">
        <img src="/favicon.svg" alt="" className="size-12 rounded-xl" />
        <h1 className="mt-10 text-[40px] leading-[1.05] font-semibold tracking-[-0.035em]">
          We'll be right back
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
          SafeSpend is down for maintenance, so logging in and signing up are paused. This page
          opens by itself when we're back.
        </p>
      </div>
      <div className="space-y-3 pt-8">
        <Button
          size="lg"
          className="h-12 w-full"
          onClick={() => {
            if (!anonymous || startAsGuest(confirmUnsavedLoss)) navigate('/')
          }}
        >
          {anonymous ? 'Start now as a guest' : 'Back to my budget'}
        </Button>
        {anonymous && (
          <p className="text-center text-[12px] text-muted-foreground">
            Your budget stays on this device. Create an account later to back it up.
          </p>
        )}
      </div>
    </main>
  )
}
