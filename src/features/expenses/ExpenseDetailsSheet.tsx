import { format, parseISO } from 'date-fns'
import { CalendarClock, MapPin, Pencil, Store, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { CategoryIcon } from '@/components/shared/CategoryIcon'
import { ConfirmDialog } from '@/components/shared/ConfirmDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent } from '@/components/ui/sheet'
import { paymentLabel } from '@/constants/payments'
import { formatMoney } from '@/lib/money'
import { useDataStore } from '@/stores/useDataStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { toast } from '@/stores/useToastStore'
import { useUiStore } from '@/stores/useUiStore'
import { ManageRecurringSheet } from './ManageRecurringSheet'

export function ExpenseDetailsSheet() {
  const detailsId = useUiStore((s) => s.detailsId)
  const closeDetails = useUiStore((s) => s.closeDetails)
  const openExpenseSheet = useUiStore((s) => s.openExpenseSheet)
  const expense = useDataStore((s) => s.expenses.find((e) => e.id === detailsId))
  const category = useDataStore((s) => s.categories.find((c) => c.id === expense?.categoryId))
  const rule = useDataStore((s) =>
    expense?.recurringRuleId ? s.recurringRules.find((r) => r.id === expense.recurringRuleId) : undefined,
  )
  const currency = useSettingsStore((s) => s.currency)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [manageRecurringOpen, setManageRecurringOpen] = useState(false)

  return (
    <>
      <Sheet open={Boolean(detailsId)} onOpenChange={(o) => !o && closeDetails()}>
        <SheetContent title="Expense">
          {expense && (
            <div className="space-y-5 pt-1">
              <div className="flex items-center gap-4">
                <CategoryIcon category={category} size="lg" />
                <div className="min-w-0">
                  <p className="tnum text-3xl font-bold tracking-tight">
                    {formatMoney(expense.amount, currency)}
                  </p>
                  <p className="truncate text-[14px] text-muted-foreground">{expense.title}</p>
                </div>
              </div>

              <div className="flex flex-wrap gap-1.5">
                <Badge variant="muted">{category?.name ?? 'Others'}</Badge>
                <Badge variant="muted">{paymentLabel(expense.paymentMethod)}</Badge>
                {expense.isRecurring && <Badge>Recurring</Badge>}
              </div>

              {rule && (
                <button
                  type="button"
                  onClick={() => setManageRecurringOpen(true)}
                  className="flex w-full items-center justify-between rounded-card bg-muted/50 p-3 text-left text-[13px]"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <CalendarClock className="size-4 text-muted-foreground" />
                    Manage recurring
                  </span>
                  <span className="text-muted-foreground">{rule.frequency}</span>
                </button>
              )}

              <div className="space-y-2.5 rounded-card bg-muted/50 p-4 text-[13px]">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">When</span>
                  <span className="font-medium">
                    {format(parseISO(expense.occurredAt), 'EEE, d MMM yyyy · h:mm a')}
                  </span>
                </div>
                {expense.merchant && (
                  <div className="flex justify-between">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <Store className="size-3.5" /> Merchant
                    </span>
                    <span className="font-medium">{expense.merchant}</span>
                  </div>
                )}
                {expense.location && (
                  <div className="flex justify-between">
                    <span className="flex items-center gap-1 text-muted-foreground">
                      <MapPin className="size-3.5" /> Location
                    </span>
                    <span className="font-medium">{expense.location}</span>
                  </div>
                )}
                {expense.note && (
                  <div>
                    <span className="text-muted-foreground">Note</span>
                    <p className="mt-0.5 font-medium">{expense.note}</p>
                  </div>
                )}
              </div>

              <div className="flex gap-2.5">
                <Button
                  variant="secondary"
                  className="flex-1"
                  onClick={() => {
                    closeDetails()
                    openExpenseSheet({ expense })
                  }}
                >
                  <Pencil /> Edit
                </Button>
                <Button
                  variant="destructive"
                  className="flex-1"
                  onClick={() => setConfirmOpen(true)}
                >
                  <Trash2 /> Delete
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete this expense?"
        description={
          expense
            ? `"${expense.title}" (${formatMoney(expense.amount, currency)}) will be removed. This can't be undone.`
            : ''
        }
        onConfirm={() => {
          if (expense) {
            useDataStore.getState().deleteExpense(expense.id)
            toast('Expense deleted', 'success')
          }
          closeDetails()
        }}
      />

      <ManageRecurringSheet
        ruleId={manageRecurringOpen ? (rule?.id ?? null) : null}
        onClose={() => setManageRecurringOpen(false)}
      />
    </>
  )
}
