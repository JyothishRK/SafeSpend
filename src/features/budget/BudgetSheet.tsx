import { getDaysInMonth } from 'date-fns'
import { useEffect, useState } from 'react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { localMonthKey, monthKey, monthLabel } from '@/lib/dates'
import { currencySymbol, formatMoney, toMajorString, toMinor } from '@/lib/money'
import { useDataStore } from '@/stores/useDataStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { toast } from '@/stores/useToastStore'

interface BudgetSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function BudgetSheet({ open, onOpenChange }: BudgetSheetProps) {
  const budgets = useDataStore((s) => s.budgets)
  const expenses = useDataStore((s) => s.expenses)
  const setBudget = useDataStore((s) => s.setBudget)
  const currency = useSettingsStore((s) => s.currency)

  const currentMonth = monthKey(new Date())
  const current = budgets[currentMonth]
  const [value, setValue] = useState('')
  const [touched, setTouched] = useState(false)

  useEffect(() => {
    if (open) {
      setValue(current ? toMajorString(current.amount) : '')
      setTouched(false)
    }
  }, [open, current])

  const minor = toMinor(value)
  const perDay = minor > 0 ? Math.floor(minor / getDaysInMonth(new Date())) : 0

  const history = Object.values(budgets)
    .filter((b) => b.month !== currentMonth)
    .sort((a, b) => b.month.localeCompare(a.month))
    .slice(0, 12)
    .map((b) => {
      const spent = expenses
        .filter((e) => localMonthKey(e.occurredAt) === b.month)
        .reduce((s, e) => s + e.amount, 0)
      return { ...b, spent, delta: b.amount - spent }
    })

  const save = (e: React.FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (minor <= 0) return
    setBudget(currentMonth, minor)
    toast(`Budget for ${monthLabel(currentMonth)} updated`, 'success')
    onOpenChange(false)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Monthly budget">
        <form onSubmit={save} className="space-y-5 pt-2">
          <div>
            <Label htmlFor="budget">{monthLabel(currentMonth)}</Label>
            <div className="relative mt-1.5">
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-2xl font-semibold text-muted-foreground">
                {currencySymbol(currency)}
              </span>
              <Input
                id="budget"
                type="number"
                inputMode="numeric"
                min="1"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="tnum h-16 pl-10 text-3xl font-bold"
              />
            </div>
            <p className="mt-2 h-4 text-[12px] font-medium text-primary">
              {perDay > 0 && `≈ ${formatMoney(perDay, currency)} per day`}
            </p>
            {touched && minor <= 0 && (
              <p className="text-[12px] text-destructive">Enter an amount greater than 0</p>
            )}
          </div>

          <Button type="submit" size="lg" className="w-full" disabled={minor <= 0}>
            Save budget
          </Button>

          {history.length > 0 && (
            <div>
              <h3 className="mb-2 text-[13px] font-semibold text-muted-foreground">History</h3>
              <div className="space-y-2">
                {history.map((h) => (
                  <div
                    key={h.month}
                    className="flex items-center justify-between rounded-xl bg-muted/50 px-4 py-3"
                  >
                    <div>
                      <p className="text-[13px] font-medium">{monthLabel(h.month)}</p>
                      <p className="tnum text-[12px] text-muted-foreground">
                        {formatMoney(h.spent, currency)} of {formatMoney(h.amount, currency)}
                      </p>
                    </div>
                    <Badge variant={h.delta >= 0 ? 'default' : 'destructive'} className="tnum">
                      {h.delta >= 0
                        ? `Saved ${formatMoney(h.delta, currency)}`
                        : `Over by ${formatMoney(-h.delta, currency)}`}
                    </Badge>
                  </div>
                ))}
              </div>
            </div>
          )}
        </form>
      </SheetContent>
    </Sheet>
  )
}
