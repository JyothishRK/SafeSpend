import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect } from 'react'
import { Navigate, Outlet, useLocation, useSearchParams } from 'react-router-dom'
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
  const location = useLocation()
  const reduceMotion = useReducedMotion()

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
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: -6 }}
            transition={
              reduceMotion
                ? { duration: 0.12 }
                : { type: 'spring', bounce: 0, duration: 0.32 }
            }
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>
      <BottomNav onAdd={() => openExpenseSheet()} />
      <ExpenseFormSheet />
      <ExpenseDetailsSheet />
    </div>
  )
}
