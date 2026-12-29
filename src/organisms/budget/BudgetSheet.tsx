import { getDaysInMonth } from 'date-fns'
import { useEffect, useState } from 'react'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { localMonthKey, monthKey, monthLabel } from '@/shared/lib/dates'
import { floorAmount } from '@/shared/lib/amount'
import { amountProblem, currencySymbol, formatMoney, hasThreeDecimals, toMajorString, toMinor } from '@/shared/lib/money'
import { useDataStore } from '@/shared/stores/useDataStore'
import { cn } from '@/shared/lib/cn'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { toast } from '@/shared/stores/useToastStore'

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
      setValue(current ? toMajorString(current.amount, currency) : '')
      setTouched(false)
    }
  }, [open, current, currency])

  const minor = toMinor(value, currency)
  const problem = amountProblem(minor)
  const perDay = minor > 0 ? floorAmount(minor / getDaysInMonth(new Date()), currency) : 0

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
    if (problem) return
    setBudget(currentMonth, minor)
    toast(`Budget for ${monthLabel(currentMonth)} updated`, 'success')
    onOpenChange(false)
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Monthly budget">
        <form onSubmit={save} className="space-y-6 pt-2">
          <div>
            <Label htmlFor="budget" className="text-[11px] tracking-[0.08em] uppercase">
              {monthLabel(currentMonth)}
            </Label>
            <div className="relative mt-2">
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-2xl font-medium text-muted-foreground">
                {currencySymbol(currency)}
              </span>
              <Input
                id="budget"
                type="number"
                inputMode={hasThreeDecimals(currency) ? 'decimal' : 'numeric'}
                step={hasThreeDecimals(currency) ? '0.001' : '1'}
                min="1"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                className="num-display h-16 text-[32px]"
                style={{ paddingLeft: 24 + currencySymbol(currency).length * 16 }}
              />
            </div>
            <p className="tnum mt-2 h-4 text-[12px] font-medium text-muted-foreground">
              {perDay > 0 && `≈ ${formatMoney(perDay, currency)} per day`}
            </p>
            {(touched || minor > 0) && problem && (
              <p role="alert" className="text-[12px] text-destructive">{problem}</p>
            )}
          </div>

          <Button type="submit" size="lg" className="h-12 w-full" disabled={problem !== null}>
            Save budget
          </Button>

          {history.length > 0 && (
            <div>
              <h3 className="eyebrow border-b border-border pb-2">History</h3>
              <div>
                {history.map((h) => (
                  <div
                    key={h.month}
                    className="flex items-center justify-between border-b border-border py-3 last:border-b-0"
                  >
                    <div>
                      <p className="text-[14px] font-medium">{monthLabel(h.month)}</p>
                      <p className="tnum mt-0.5 text-[12px] text-muted-foreground">
                        {formatMoney(h.spent, currency)} of {formatMoney(h.amount, currency)}
                      </p>
                    </div>
                    <span
                      className={cn(
                        'tnum text-[13px] font-medium',
                        h.delta >= 0 ? 'text-primary' : 'text-destructive',
                      )}
                    >
                      {h.delta >= 0
                        ? `Saved ${formatMoney(h.delta, currency)}`
                        : `Over by ${formatMoney(-h.delta, currency)}`}
                    </span>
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
