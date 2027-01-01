import { useEffect } from 'react'
import { RouterProvider } from 'react-router-dom'
import { Toaster } from '@/molecules/Toaster'
import { monthKey } from '@/shared/lib/dates'
import { restoreSession } from '@/shared/services/api/client'
import { watchMaintenance } from '@/shared/services/maintenance'
import { initSync } from '@/shared/services/sync/outbox'
import { processDueRecurringRules } from '@/app/recurring/process'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { applyTheme, useSettingsStore } from '@/shared/stores/useSettingsStore'
import { router } from './routes'

/** Marks a carried amount that the server has not been asked about yet. */
const PROVISIONAL = ''

function latestBefore(month: string) {
  const { budgets } = useDataStore.getState()
  const latest = Object.keys(budgets).filter((m) => m < month).sort().at(-1)
  return latest && budgets[latest].amount
}

/**
 * New month with no budget yet → carry forward the most recent amount. For an account it only shows
 * on this device until the first sync: the month may already have a budget, set on another device or
 * through Claude, and saving the old amount first would overwrite it.
 */
function carryBudgetForward() {
  const { budgets, setBudget } = useDataStore.getState()
  const current = monthKey(new Date())
  if (budgets[current]) return
  const amount = latestBefore(current)
  if (!amount) return
  if (useAuthStore.getState().mode === 'guest') setBudget(current, amount)
  else useDataStore.setState({ budgets: { ...budgets, [current]: { month: current, amount, updatedAt: PROVISIONAL } } })
}

/** After a sync that brought no budget for the month, the latest amount, which that sync may have changed, is saved. */
function confirmCarriedBudget() {
  const { budgets, lastSyncAt, setBudget } = useDataStore.getState()
  const budget = budgets[monthKey(new Date())]
  if (lastSyncAt && budget?.updatedAt === PROVISIONAL) setBudget(budget.month, latestBefore(budget.month) || budget.amount)
}

export default function App() {
  const theme = useSettingsStore((s) => s.theme)

  useEffect(() => {
    applyTheme(theme)
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme(useSettingsStore.getState().theme)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [theme])

  useEffect(() => {
    let cancelled = false
    const stopMaintenance = watchMaintenance()
    carryBudgetForward()
    const stopWatching = useDataStore.subscribe((s, prev) => {
      if (s.lastSyncAt !== prev.lastSyncAt) {
        carryBudgetForward()
        confirmCarriedBudget()
      }
    })
    void (async () => {
      await restoreSession()
      if (cancelled) return
      initSync()
      processDueRecurringRules()
    })()
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        carryBudgetForward()
        processDueRecurringRules()
      }
    }
    document.addEventListener('visibilitychange', onVisible)

    // In case the app is simply left open across midnight on the 1st, with no
    // resume or sync to catch it. Re-armed each time rather than a repeating
    // interval, so a change of system clock/timezone can't leave it stuck firing
    // at the wrong moment.
    let midnightTimer: ReturnType<typeof setTimeout>
    const armMidnightTimer = () => {
      const now = new Date()
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
      midnightTimer = setTimeout(() => {
        carryBudgetForward()
        armMidnightTimer()
      }, nextMidnight.getTime() - now.getTime())
    }
    armMidnightTimer()

    return () => {
      cancelled = true
      stopMaintenance()
      stopWatching()
      document.removeEventListener('visibilitychange', onVisible)
      clearTimeout(midnightTimer)
    }
  }, [])

  return (
    <ErrorBoundary>
      <RouterProvider router={router} />
      <Toaster />
    </ErrorBoundary>
  )
}
