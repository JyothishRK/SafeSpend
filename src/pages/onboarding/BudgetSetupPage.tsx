import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { getDaysInMonth } from 'date-fns'
import { monthKey, monthLabel } from '@/shared/lib/dates'
import { currencySymbol, formatMoney, toMinor } from '@/shared/lib/money'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'

// AppLayout hard-redirects to /setup whenever no budget exists for the
// current month, so "skip" can't leave the budget unset — it has to seed
// something. 15,000 matches this page's own placeholder value.
const DEFAULT_BUDGET_MINOR = 1_500_000

export default function BudgetSetupPage() {
  const mode = useAuthStore((s) => s.mode)
  const currency = useSettingsStore((s) => s.currency)
  const setBudget = useDataStore((s) => s.setBudget)
  const hasBudget = useDataStore((s) => Boolean(s.budgets[monthKey(new Date())]))
  const [value, setValue] = useState('')
  const [touched, setTouched] = useState(false)
  const navigate = useNavigate()

  if (mode === 'anonymous') return <Navigate to="/welcome" replace />
  if (hasBudget) return <Navigate to="/" replace />

  const minor = toMinor(value)
  const perDay = minor > 0 ? Math.floor(minor / getDaysInMonth(new Date())) : 0

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (minor <= 0) return
    setBudget(monthKey(new Date()), minor)
    navigate('/', { replace: true })
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6">
      <h1 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.03em]">
        Set your monthly budget
      </h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
        For {monthLabel(monthKey(new Date()))}. You can change it anytime in your profile.
      </p>

      <form onSubmit={submit} className="mt-10">
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-3xl font-medium text-muted-foreground">
            {currencySymbol(currency)}
          </span>
          <Input
            autoFocus
            type="number"
            inputMode="numeric"
            min="1"
            placeholder="15,000"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label="Monthly budget"
            className="num-display h-20 rounded-card pl-12 text-[40px]"
          />
        </div>
        <p className="tnum mt-3 h-5 text-center text-[13px] font-medium text-muted-foreground">
          {perDay > 0 && `That's about ${formatMoney(perDay, currency)} per day`}
        </p>
        {touched && minor <= 0 && (
          <p className="text-center text-[12px] text-destructive">Enter an amount greater than 0</p>
        )}
        <Button type="submit" size="lg" className="mt-6 h-12 w-full" disabled={minor <= 0}>
          Start tracking
        </Button>
        <button
          type="button"
          onClick={() => {
            setBudget(monthKey(new Date()), DEFAULT_BUDGET_MINOR)
            navigate('/', { replace: true })
          }}
          className="mt-4 w-full text-center text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          Skip for now — start with {formatMoney(DEFAULT_BUDGET_MINOR, currency)}, edit anytime
        </button>
      </form>
    </div>
  )
}
