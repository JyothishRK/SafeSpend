import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { getDaysInMonth } from 'date-fns'
import { monthKey, monthLabel } from '@/lib/dates'
import { currencySymbol, formatMoney, toMinor } from '@/lib/money'
import { useAuthStore } from '@/stores/useAuthStore'
import { useDataStore } from '@/stores/useDataStore'
import { useSettingsStore } from '@/stores/useSettingsStore'

export default function BudgetSetupPage() {
  const mode = useAuthStore((s) => s.mode)
  const currency = useSettingsStore((s) => s.currency)
  const setBudget = useDataStore((s) => s.setBudget)
  const hasBudget = useDataStore((s) => Boolean(s.budgets[monthKey(new Date())]))
  const [value, setValue] = useState('')
  const navigate = useNavigate()

  if (mode === 'anonymous') return <Navigate to="/welcome" replace />
  if (hasBudget) return <Navigate to="/" replace />

  const minor = toMinor(value)
  const perDay = minor > 0 ? Math.floor(minor / getDaysInMonth(new Date())) : 0

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (minor <= 0) return
    setBudget(monthKey(new Date()), minor)
    navigate('/', { replace: true })
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6">
      <h1 className="text-[26px] font-bold tracking-tight">Set your monthly budget</h1>
      <p className="mt-2 text-[14px] text-muted-foreground">
        For {monthLabel(monthKey(new Date()))}. You can change it anytime in your profile.
      </p>

      <form onSubmit={submit} className="mt-8">
        <div className="relative">
          <span className="pointer-events-none absolute top-1/2 left-5 -translate-y-1/2 text-3xl font-semibold text-muted-foreground">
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
            className="tnum h-20 rounded-card pl-12 text-4xl font-bold"
          />
        </div>
        <p className="mt-3 h-5 text-center text-[13px] font-medium text-primary">
          {perDay > 0 && `That's about ${formatMoney(perDay, currency)} per day`}
        </p>
        <Button type="submit" size="lg" className="mt-6 w-full" disabled={minor <= 0}>
          Start tracking
        </Button>
      </form>
    </div>
  )
}
