import { useEffect } from 'react'
import { RouterProvider } from 'react-router-dom'
import { Toaster } from '@/molecules/Toaster'
import { monthKey } from '@/shared/lib/dates'
import { restoreSession } from '@/shared/services/api/client'
import { initSync } from '@/shared/services/sync/outbox'
import { processDueRecurringRules } from '@/app/recurring/process'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { applyTheme, useSettingsStore } from '@/shared/stores/useSettingsStore'
import { router } from './routes'

/** Marks a carried amount that the server has not been asked about yet. */
const PROVISIONAL = ''

/**
 * New month with no budget yet → carry forward the most recent amount. For an account it only shows
 * on this device until the first sync: the month may already have a budget, set on another device or
 * through Claude, and saving the old amount first would overwrite it.
 */
function carryBudgetForward() {
  const { budgets, setBudget } = useDataStore.getState()
  const current = monthKey(new Date())
  if (budgets[current]) return
  const latest = Object.keys(budgets).filter((m) => m < current).sort().at(-1)
  if (!latest) return
  const { amount } = budgets[latest]
  if (useAuthStore.getState().mode === 'guest') setBudget(current, amount)
  else useDataStore.setState({ budgets: { ...budgets, [current]: { month: current, amount, updatedAt: PROVISIONAL } } })
}

/** After a sync that brought no budget for the month, the carried amount is saved for good. */
function confirmCarriedBudget() {
  const { budgets, lastSyncAt, setBudget } = useDataStore.getState()
  const budget = budgets[monthKey(new Date())]
  if (lastSyncAt && budget?.updatedAt === PROVISIONAL) setBudget(budget.month, budget.amount)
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
    carryBudgetForward()
    const stopWatching = useDataStore.subscribe((s, prev) => {
      if (s.lastSyncAt !== prev.lastSyncAt) confirmCarriedBudget()
    })
    void (async () => {
      await restoreSession()
      if (cancelled) return
      initSync()
      processDueRecurringRules()
    })()
    const onVisible = () => {
      if (document.visibilityState === 'visible') processDueRecurringRules()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      stopWatching()
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [])

  return (
    <ErrorBoundary>
      <RouterProvider router={router} />
      <Toaster />
    </ErrorBoundary>
  )
}
