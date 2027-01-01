import { format, parseISO } from 'date-fns'
import { CalendarClock, ChevronRight, MapPin, Pencil, Store, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { CategoryIcon } from '@/molecules/CategoryIcon'
import { MoneyTicker } from '@/molecules/MoneyTicker'
import { Badge } from '@/atoms/badge'
import { Button } from '@/atoms/button'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { paymentLabel } from '@/constants/payments'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { deleteExpenseWithUndo } from '@/shared/stores/useToastStore'
import { useUiStore } from '@/shared/stores/useUiStore'
import { ManageRecurringSheet } from './ManageRecurringSheet'

const ROW = 'flex min-h-12 items-center justify-between gap-4 border-b border-border'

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
  const [manageRecurringOpen, setManageRecurringOpen] = useState(false)

  return (
    <>
      <Sheet open={Boolean(detailsId)} onOpenChange={(o) => !o && closeDetails()}>
        <SheetContent title="Expense">
          {expense && (
            <div className="pt-2">
              <div className="flex flex-col items-center pb-6 text-center">
                <CategoryIcon category={category} size="lg" />
                <p className="@container mt-4 max-w-full">
                  <MoneyTicker amount={expense.amount} currency={currency} className="num-display text-[48px]" fit={48} />
                </p>
                <p className="mt-2 max-w-full truncate text-[15px] font-medium">{expense.title}</p>
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  <Badge variant="muted">{category?.name ?? 'Others'}</Badge>
                  <Badge variant="muted">{paymentLabel(expense.paymentMethod)}</Badge>
                  {expense.isRecurring && <Badge variant="muted">Recurring</Badge>}
                </div>
              </div>

              <div className="border-t border-border text-[14px]">
                <div className={ROW}>
                  <span className="text-muted-foreground">When</span>
                  <span className="tnum text-right font-medium">
                    {format(parseISO(expense.occurredAt), 'EEE, d MMM yyyy · h:mm a')}
                  </span>
                </div>
                {expense.merchant && (
                  <div className={ROW}>
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <Store className="size-3.5" /> Merchant
                    </span>
                    <span className="min-w-0 truncate font-medium">{expense.merchant}</span>
                  </div>
                )}
                {expense.location && (
                  <div className={ROW}>
                    <span className="flex items-center gap-1.5 text-muted-foreground">
                      <MapPin className="size-3.5" /> Location
                    </span>
                    <span className="min-w-0 truncate font-medium">{expense.location}</span>
                  </div>
                )}
                {expense.note && (
                  <div className="border-b border-border py-3">
                    <span className="text-muted-foreground">Note</span>
                    <p className="mt-1 font-medium">{expense.note}</p>
                  </div>
                )}
                {rule && (
                  <button
                    type="button"
                    onClick={() => setManageRecurringOpen(true)}
                    className={`${ROW} w-full text-left transition-transform active:scale-[0.98] motion-reduce:transition-none motion-reduce:active:scale-100`}
                  >
                    <span className="flex items-center gap-1.5 font-medium">
                      <CalendarClock className="size-3.5 text-muted-foreground" />
                      Manage recurring
                    </span>
                    <span className="flex items-center gap-1 text-muted-foreground">
                      {rule.frequency}
                      <ChevronRight className="size-4" />
                    </span>
                  </button>
                )}
              </div>

              <div className="space-y-1 pt-5">
                <Button
                  variant="secondary"
                  size="lg"
                  className="w-full"
                  onClick={() => {
                    closeDetails()
                    openExpenseSheet({ expense })
                  }}
                >
                  <Pencil /> Edit
                </Button>
                <Button
                  variant="ghost"
                  className="w-full text-destructive hover:bg-destructive/10"
                  onClick={() => {
                    closeDetails()
                    deleteExpenseWithUndo(expense)
                  }}
                >
                  <Trash2 /> Delete
                </Button>
              </div>
            </div>
          )}
        </SheetContent>
      </Sheet>

      <ManageRecurringSheet
        ruleId={manageRecurringOpen ? (rule?.id ?? null) : null}
        onClose={() => setManageRecurringOpen(false)}
      />
    </>
  )
}
