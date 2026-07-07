import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect } from 'react'
import { RouterProvider } from 'react-router-dom'
import { Toaster } from '@/components/shared/Toaster'
import { monthKey } from '@/lib/dates'
import { initSync } from '@/services/sync/outbox'
import { processDueRecurringRules } from '@/services/recurring/process'
import { useDataStore } from '@/stores/useDataStore'
import { applyTheme, useSettingsStore } from '@/stores/useSettingsStore'
import { router } from './routes'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 60_000, retry: 1 } },
})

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
    carryBudgetForward()
    initSync()
    processDueRecurringRules()
    const onVisible = () => {
      if (document.visibilityState === 'visible') processDueRecurringRules()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [])

  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
      <Toaster />
    </QueryClientProvider>
  )
}
