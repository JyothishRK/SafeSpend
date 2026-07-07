import { useEffect } from 'react'
import { Navigate, Outlet, useSearchParams } from 'react-router-dom'
import { BottomNav } from '@/components/shared/BottomNav'
import { OfflineBanner } from '@/components/shared/OfflineBanner'
import { ExpenseDetailsSheet } from '@/features/expenses/ExpenseDetailsSheet'
import { ExpenseFormSheet } from '@/features/expenses/ExpenseFormSheet'
import { monthKey } from '@/lib/dates'
import { useAuthStore } from '@/stores/useAuthStore'
import { useDataStore } from '@/stores/useDataStore'
import { useUiStore } from '@/stores/useUiStore'

export default function AppLayout() {
  const mode = useAuthStore((s) => s.mode)
  const hasBudget = useDataStore((s) => Boolean(s.budgets[monthKey(new Date())]))
  const openExpenseSheet = useUiStore((s) => s.openExpenseSheet)
  const [params, setParams] = useSearchParams()

  // PWA shortcut: "/?add=1" jumps straight into logging an expense
  useEffect(() => {
    if (params.get('add') === '1') {
      setParams({}, { replace: true })
      openExpenseSheet()
    }
  }, [params, setParams, openExpenseSheet])

  if (mode === 'anonymous') return <Navigate to="/welcome" replace />
  if (!hasBudget) return <Navigate to="/setup" replace />

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col">
      <OfflineBanner />
      <main className="flex-1 px-4 pt-4 pb-28">
        <Outlet />
      </main>
      <BottomNav onAdd={() => openExpenseSheet()} />
      <ExpenseFormSheet />
      <ExpenseDetailsSheet />
    </div>
  )
}
