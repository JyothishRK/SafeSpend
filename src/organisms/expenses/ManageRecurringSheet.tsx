import { useEffect, useState } from 'react'
import { ConfirmDialog } from '@/molecules/ConfirmDialog'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { currencySymbol, toMajorString, toMinor } from '@/shared/lib/money'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { toast } from '@/shared/stores/useToastStore'
import type { RecurringFrequency } from '@/types'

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
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (rule) {
      setAmount(toMajorString(rule.amount))
      setFrequency(rule.frequency)
    }
  }, [rule])

  return (
    <>
      <Sheet open={Boolean(rule)} onOpenChange={(o) => !o && onClose()}>
        <SheetContent title="Manage recurring">
          {rule && (
            <div className="space-y-5 pt-1">
              <p className="text-[13px] text-muted-foreground">{rule.title}</p>

              <div>
                <Label htmlFor="recur-amount">Amount</Label>
                <div className="relative mt-1.5">
                  <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-xl font-semibold text-muted-foreground">
                    {currencySymbol(currency)}
                  </span>
                  <Input
                    id="recur-amount"
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    className="tnum h-14 pl-10 text-2xl font-bold"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <Label htmlFor="recur-frequency">Repeat</Label>
                <select
                  id="recur-frequency"
                  className="mt-1.5 flex h-10 w-full rounded-xl border border-input bg-background px-3 text-[14px]"
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
                >
                  <option value="daily">Every day</option>
                  <option value="weekly">Every week</option>
                  <option value="monthly">Every month</option>
                </select>
              </div>

              <div className="space-y-2">
                <Button
                  className="w-full"
                  disabled={saving || Number.parseFloat(amount || '0') <= 0}
                  onClick={() => {
                    setSaving(true)
                    useDataStore.getState().updateRecurringRule(rule.id, {
                      amount: toMinor(amount),
                      frequency,
                    })
                    setSaving(false)
                    toast('Recurring expense updated', 'success')
                    onClose()
                  }}
                >
                  Save changes
                </Button>
                <Button
                  variant="destructive"
                  className="w-full"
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
