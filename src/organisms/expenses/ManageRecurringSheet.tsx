import { useEffect, useState } from 'react'
import { ConfirmDialog } from '@/molecules/ConfirmDialog'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { amountProblem, currencySymbol, hasThreeDecimals, toMajorString, toMinor } from '@/shared/lib/money'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { toast } from '@/shared/stores/useToastStore'
import type { RecurringFrequency } from '@/types'

// Capped at 12, not 30: the server's rule schema rejects anything higher.
const MAX_INTERVAL = 12
const UNIT: Record<RecurringFrequency, string> = { daily: 'day', weekly: 'week', monthly: 'month' }

function validInterval(v: string) {
  return /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= MAX_INTERVAL
}

/** "Repeats every week" / "Repeats every 2 weeks". */
function repeatSummary(frequency: RecurringFrequency, interval: number) {
  return interval === 1
    ? `Repeats every ${UNIT[frequency]}`
    : `Repeats every ${interval} ${UNIT[frequency]}s`
}

export function ManageRecurringSheet({
  ruleId,
  onClose,
}: {
  ruleId: string | null
  onClose: () => void
}) {
  const rule = useDataStore((s) => s.recurringRules.find((r) => r.id === ruleId))
  const currency = useSettingsStore((s) => s.currency)
  const [amount, setAmount] = useState('')
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly')
  const [every, setEvery] = useState('1')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (rule) {
      setAmount(toMajorString(rule.amount, currency))
      setFrequency(rule.frequency)
      setEvery(String(rule.interval))
    }
  }, [rule, currency])

  const intervalOk = validInterval(every)
  const problem = amountProblem(toMinor(amount, currency))

  return (
    <>
      <Sheet open={Boolean(rule)} onOpenChange={(o) => !o && onClose()}>
        <SheetContent title="Manage recurring">
          {rule && (
            <div className="pt-2">
              <div className="pb-6 text-center">
                <p className="truncate text-[15px] font-medium">{rule.title}</p>
                <Label htmlFor="recur-amount" className="eyebrow mt-4 block text-[11px]">
                  Amount
                </Label>
                <div className="mt-2 flex items-baseline justify-center gap-1.5">
                  <span className="num-display pointer-events-none text-[26px] text-muted-foreground">
                    {currencySymbol(currency)}
                  </span>
                  <Input
                    id="recur-amount"
                    type="number"
                    inputMode="decimal"
                    step={hasThreeDecimals(currency) ? '0.001' : '0.01'}
                    min="0"
                    style={{ width: `${Math.max(amount.length, 1) + 0.5}ch` }}
                    className="num-display h-14 max-w-[calc(100%-2.5rem)] min-w-0 [appearance:textfield] rounded-none border-0 bg-transparent px-0 text-[44px] caret-primary focus-visible:ring-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
              </div>

              <div className="flex min-h-14 items-center justify-between gap-3 border-y border-border">
                <Label htmlFor="recur-frequency" className="text-[14px]">
                  Repeat
                </Label>
                <select
                  id="recur-frequency"
                  className="h-11 rounded-xl bg-muted px-3 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                >
                  <option value="daily">Every day</option>
                  <option value="weekly">Every week</option>
                  <option value="monthly">Every month</option>
                </select>
              </div>

              <div className="flex min-h-14 items-center gap-3 border-b border-border transition-colors focus-within:border-ring">
                <Label htmlFor="recur-interval" className="shrink-0 text-[14px]">
                  Every
                </Label>
                <Input
                  id="recur-interval"
                  type="number"
                  inputMode="numeric"
                  min="1"
                  max={MAX_INTERVAL}
                  step="1"
                  aria-invalid={!intervalOk}
                  className="tnum h-12 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 text-right focus-visible:ring-0"
                  value={every}
                  onChange={(e) => setEvery(e.target.value)}
                />
                <span className="shrink-0 text-[14px] text-muted-foreground">
                  {UNIT[frequency]}
                  {every === '1' ? '' : 's'}
                </span>
              </div>
              {intervalOk ? (
                <p className="mt-2 text-[12px] text-muted-foreground">
                  {repeatSummary(frequency, Number(every))}
                </p>
              ) : (
                <p className="mt-1 text-[12px] text-destructive">
                  Enter a whole number from 1 to {MAX_INTERVAL}
                </p>
              )}

              {toMinor(amount, currency) > 0 && problem && (
                <p role="alert" className="mt-1 text-[12px] text-destructive">{problem}</p>
              )}

              <div className="space-y-1 pt-5">
                <Button
                  size="lg"
                  className="w-full"
                  disabled={saving || problem !== null || !intervalOk}
                  onClick={() => {
                    setSaving(true)
                    useDataStore.getState().updateRecurringRule(rule.id, {
                      amount: toMinor(amount, currency),
                      frequency,
                      interval: Number(every),
                    })
                    setSaving(false)
                    toast('Recurring expense updated', 'success')
                    onClose()
                  }}
                >
                  Save changes
                </Button>
                <Button
                  variant="ghost"
                  className="w-full text-destructive hover:bg-destructive/10"
                  onClick={() => setConfirmOpen(true)}
                >
                  Cancel recurring
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Cancel this recurring expense?"
        description={
          rule ? `"${rule.title}" will stop auto-logging. Past entries stay.` : ''
        }
        onConfirm={() => {
          if (rule) {
            useDataStore.getState().deleteRecurringRule(rule.id)
            toast('Recurring expense cancelled', 'success')
          }
          setConfirmOpen(false)
          onClose()
        }}
      />
    </>
  )
}
