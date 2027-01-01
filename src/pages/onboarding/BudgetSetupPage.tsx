import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { getDaysInMonth } from 'date-fns'
import { defaultBudgetMinor } from '@/constants/currencies'
import { CurrencySelect } from '@/molecules/CurrencySelect'
import { monthKey, monthLabel } from '@/shared/lib/dates'
import { floorAmount } from '@/shared/lib/amount'
import { amountProblem, currencySymbol, formatMoney, hasThreeDecimals, toMajorString, toMinor } from '@/shared/lib/money'
import { scheduleSync } from '@/shared/services/sync/outbox'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'

// AppLayout hard-redirects to /setup whenever no budget exists for the
// current month, so "skip" can't leave the budget unset — it has to seed
// something, which is also this page's own placeholder value.

export default function BudgetSetupPage() {
  const mode = useAuthStore((s) => s.mode)
  const currency = useSettingsStore((s) => s.currency)
  const setCurrency = useSettingsStore((s) => s.setCurrency)
  const setBudget = useDataStore((s) => s.setBudget)
  const hasBudget = useDataStore((s) => Boolean(s.budgets[monthKey(new Date())]))
  // Pre-filled with a real, editable default so the field never just shows a
  // placeholder that looks filled in but isn't (see F39): a first-time guest
  // who doesn't touch the field can still submit a valid budget.
  const [value, setValue] = useState(() => toMajorString(defaultBudgetMinor(currency), currency))
  const [dirty, setDirty] = useState(false)
  const [touched, setTouched] = useState(false)
  const navigate = useNavigate()

  if (mode === 'anonymous') return <Navigate to="/welcome" replace />
  if (hasBudget) return <Navigate to="/" replace />

  const minor = toMinor(value, currency)
  const problem = amountProblem(minor)
  const symbol = currencySymbol(currency)
  const startWith = defaultBudgetMinor(currency)
  const perDay = minor > 0 ? floorAmount(minor / getDaysInMonth(new Date()), currency) : 0

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (problem) return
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
            {symbol}
          </span>
          <Input
            autoFocus
            type="number"
            inputMode={hasThreeDecimals(currency) ? 'decimal' : 'numeric'}
            step={hasThreeDecimals(currency) ? '0.001' : '1'}
            min="1"
            placeholder={(startWith / 100).toLocaleString(currency === 'INR' ? 'en-IN' : undefined)}
            value={value}
            onChange={(e) => {
              setValue(e.target.value)
              setDirty(true)
            }}
            aria-label="Monthly budget"
            className="num-display h-20 rounded-card text-[40px]"
            style={{ paddingLeft: 28 + symbol.length * 20 }}
          />
        </div>
        <div className="mt-3">
          <CurrencySelect
            value={currency}
            onChange={(code) => {
              setCurrency(code)
              if (!dirty) setValue(toMajorString(defaultBudgetMinor(code), code))
              scheduleSync()
            }}
          />
        </div>
        <p className="tnum mt-3 h-5 text-center text-[13px] font-medium text-muted-foreground">
          {perDay > 0 && `That's about ${formatMoney(perDay, currency)} per day`}
        </p>
        {(touched || minor > 0) && problem && (
          <p role="alert" className="text-center text-[12px] text-destructive">{problem}</p>
        )}
        {/* Not disabled by `problem`: a disabled button swallows the click
            entirely, so a person who clears the field sees nothing happen
            (see F39). Submitting with an invalid amount now always shows
            the inline error instead of silently doing nothing. */}
        <Button type="submit" size="lg" className="mt-6 h-12 w-full">
          Start tracking
        </Button>
        <button
          type="button"
          onClick={() => {
            setBudget(monthKey(new Date()), startWith)
            navigate('/', { replace: true })
          }}
          className="mt-4 w-full text-center text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          Skip for now — start with {formatMoney(startWith, currency)}, edit anytime
        </button>
      </form>
    </div>
  )
}
