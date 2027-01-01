import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { AlertCircle, Loader2 } from 'lucide-react'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { Link, Navigate, useLocation, useOutlet, useSearchParams } from 'react-router-dom'
import { Button } from '@/atoms/button'
import { BottomNav } from '@/molecules/BottomNav'
import { OfflineBanner } from '@/molecules/OfflineBanner'
import { useMaintenance } from '@/molecules/useMaintenance'
import { PullToRefresh } from '@/molecules/PullToRefresh'
import { countParked } from '@/shared/services/sync/outbox'
import { SyncBadge } from '@/molecules/SyncBadge'
import { ExpenseDetailsSheet } from '@/organisms/expenses/ExpenseDetailsSheet'
import { ExpenseFormSheet } from '@/organisms/expenses/ExpenseFormSheet'
import { monthKey } from '@/shared/lib/dates'
import { isApiEnabled } from '@/shared/services/api/client'
import {
  getSyncStatusSnapshot,
  subscribeSyncStatus,
  syncWithServer,
} from '@/shared/services/sync/outbox'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useUiStore } from '@/shared/stores/useUiStore'

/**
 * Pull to refresh = sync now. The short beat keeps the spinner readable when
 * there is nothing to wait for (guest/local mode, offline, sync already running).
 */
async function refresh() {
  await Promise.all([
    isApiEnabled ? syncWithServer() : undefined,
    new Promise((resolve) => setTimeout(resolve, 500)),
  ])
}

/**
 * Pins the route element to the location this frame mounted with. `<Outlet />`
 * reads live router context, so an exiting page would otherwise re-render with
 * the *incoming* route's content and get animated out instead of in.
 */
function RouteFrame() {
  const [outlet] = useState(useOutlet())
  return outlet
}

export default function AppShell() {
  const mode = useAuthStore((s) => s.mode)
  const hasBudget = useDataStore((s) => Boolean(s.budgets[monthKey(new Date())]))
  const lastSyncAt = useDataStore((s) => s.lastSyncAt)
  const { lastError } = useSyncExternalStore(subscribeSyncStatus, getSyncStatusSnapshot)
  const openExpenseSheet = useUiStore((s) => s.openExpenseSheet)
  const [params, setParams] = useSearchParams()
  const location = useLocation()
  const maintenance = useMaintenance()
  const hasParked = useDataStore((s) => countParked(s.outbox) > 0)
  const reduceMotion = useReducedMotion()

  // PWA shortcut: "/?add=1" jumps straight into logging an expense
  useEffect(() => {
    if (params.get('add') === '1') {
      setParams({}, { replace: true })
      openExpenseSheet()
    }
  }, [params, setParams, openExpenseSheet])

  if (mode === 'anonymous') return <Navigate to="/welcome" replace />
  if (!hasBudget) {
    // An authenticated user's first pull since login hasn't landed yet — a budget
    // may still be coming from the server. Redirecting to /setup here would let
    // "Skip" overwrite it before it ever arrives.
    if (mode === 'authenticated' && !lastSyncAt) {
      if (lastError) {
        return (
          <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
            <AlertCircle className="size-5 text-warning" />
            <p className="text-[15px] text-muted-foreground">Couldn't load your data.</p>
            <Button onClick={() => void syncWithServer()}>Retry</Button>
          </div>
        )
      }
      return (
        <div className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
          <Loader2 className="size-5 animate-spin text-muted-foreground" />
          <p className="text-[15px] text-muted-foreground">Loading your data…</p>
        </div>
      )
    }
    return <Navigate to="/setup" replace />
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <div className="app-ambient" aria-hidden="true">
        <div className="app-ambient-blob -top-24 -right-20 h-72 w-72 bg-primary/60" />
        <div className="app-ambient-blob top-1/3 -left-28 h-80 w-80 bg-muted-foreground" />
        <div className="app-ambient-blob -bottom-16 right-1/4 h-64 w-64 bg-muted-foreground/80" />
      </div>
      <OfflineBanner />
      {mode === 'guest' && (
        <Link
          to="/register"
          className="flex items-center justify-center gap-1.5 bg-warning/10 px-4 py-1.5 text-center text-[12px] font-medium text-warning"
        >
          Not backed up — create an account to keep your data
        </Link>
      )}
      {isApiEnabled && (!maintenance || hasParked) && <SyncBadge />}
      <PullToRefresh onRefresh={refresh} className="flex flex-1 flex-col">
        <main className="flex-1 px-4 pt-4 pb-28">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
              transition={
                reduceMotion ? { duration: 0.12 } : { type: 'spring', bounce: 0, duration: 0.32 }
              }
            >
              <RouteFrame />
            </motion.div>
          </AnimatePresence>
        </main>
      </PullToRefresh>
      <BottomNav onAdd={() => openExpenseSheet()} />
      <ExpenseFormSheet />
      <ExpenseDetailsSheet />
    </div>
  )
}
