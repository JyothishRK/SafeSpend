import { useEffect } from 'react'
import { RouterProvider } from 'react-router-dom'
import { Toaster } from '@/molecules/Toaster'
import { monthKey } from '@/shared/lib/dates'
import { restoreSession } from '@/shared/services/api/client'
import { initSync } from '@/shared/services/sync/outbox'
import { processDueRecurringRules } from '@/app/recurring/process'
import { ErrorBoundary } from '@/app/ErrorBoundary'
import { useDataStore } from '@/shared/stores/useDataStore'
import { applyTheme, useSettingsStore } from '@/shared/stores/useSettingsStore'
import { router } from './routes'

/** New month with no budget yet → carry forward the most recent amount. */
function carryBudgetForward() {
  const { budgets, setBudget } = useDataStore.getState()
  const current = monthKey(new Date())
  if (budgets[current]) return
  const latest = Object.keys(budgets).sort().at(-1)
  if (latest) setBudget(current, budgets[latest].amount)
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
