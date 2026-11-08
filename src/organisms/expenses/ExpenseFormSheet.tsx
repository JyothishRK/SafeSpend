import { zodResolver } from '@hookform/resolvers/zod'
import { format } from 'date-fns'
import { ChevronDown, Settings2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { CategoryIcon } from '@/molecules/CategoryIcon'
import { ConfirmDialog } from '@/molecules/ConfirmDialog'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { Switch } from '@/atoms/switch'
import { Textarea } from '@/atoms/textarea'
import { PAYMENT_METHODS } from '@/constants/payments'
import { getBudgetSummary } from '@/shared/lib/budget'
import { cn } from '@/shared/lib/cn'
import { monthKey } from '@/shared/lib/dates'
import { currencySymbol, formatMoney, toMajorString, toMinor } from '@/shared/lib/money'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { toast } from '@/shared/stores/useToastStore'
import { useUiStore } from '@/shared/stores/useUiStore'
import type { PaymentMethod, RecurringFrequency } from '@/types'

const schema = z
  .object({
    amount: z
      .string()
      .min(1, 'Enter an amount')
      .refine((v) => Number.parseFloat(v) > 0, 'Amount must be greater than 0'),
    title: z.string().trim().min(1, 'Give it a short title'),
    categoryId: z.string().min(1, 'Pick a category'),
    date: z.string().min(1),
    time: z.string().min(1),
    note: z.string(),
    paymentMethod: z.enum(['cash', 'upi', 'card', 'netbanking', 'wallet', 'other']),
    merchant: z.string(),
    location: z.string(),
    isRecurring: z.boolean(),
    recurringFrequency: z.enum(['daily', 'weekly', 'monthly']),
    isSplit: z.boolean(),
    splitTotal: z.string(),
    splitPeople: z.string(),
  })
  .superRefine((v, ctx) => {
    if (v.isSplit) {
      if (!(Number.parseFloat(v.splitTotal) > 0)) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter the total bill', path: ['splitTotal'] })
      }
      if (!/^\d+$/.test(v.splitPeople) || Number(v.splitPeople) < 2) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'At least 2 people', path: ['splitPeople'] })
      }
    }
    if (new Date(`${v.date}T${v.time}`) > new Date()) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Future dates aren't allowed", path: ['date'] })
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Future dates aren't allowed", path: ['time'] })
    }
  })

type FormValues = z.infer<typeof schema>

const SPLIT_NOTE = /^Split: \D*([\d,.]+) \/ (\d+)(?: · ([\s\S]*))?$/

/** Your share of a bill in minor units, or null while the split fields are incomplete. */
function shareMinor(total: string, people: string): number | null {
  const t = toMinor(total)
  if (!(t > 0) || !/^\d+$/.test(people) || Number(people) < 2) return null
  return Math.round(t / Number(people))
}

function defaults(date: Date): FormValues {
  return {
    amount: '',
    title: '',
    categoryId: '',
    date: format(date, 'yyyy-MM-dd'),
    time: format(date, 'HH:mm'),
    note: '',
    paymentMethod: 'upi',
    merchant: '',
    location: '',
    isRecurring: false,
    recurringFrequency: 'monthly' as RecurringFrequency,
    isSplit: false,
    splitTotal: '',
    splitPeople: '2',
  }
}

export function ExpenseFormSheet() {
  const { open, expense, defaultDate } = useUiStore((s) => s.expenseSheet)
  const closeExpenseSheet = useUiStore((s) => s.closeExpenseSheet)
  const categories = useDataStore((s) => s.categories)
  const currency = useSettingsStore((s) => s.currency)
  const navigate = useNavigate()
  const [showMore, setShowMore] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const editing = Boolean(expense)
  const keepOpenRef = useRef(false)

  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: defaults(new Date()) })

  useEffect(() => {
    if (!open) return
    setShowMore(false)
    if (expense) {
      const d = new Date(expense.occurredAt)
      const m = SPLIT_NOTE.exec(expense.note ?? '')
      form.reset({
        amount: toMajorString(expense.amount),
        title: expense.title,
        categoryId: expense.categoryId,
        date: format(d, 'yyyy-MM-dd'),
        time: format(d, 'HH:mm'),
        note: m ? (m[3] ?? '') : (expense.note ?? ''),
        paymentMethod: expense.paymentMethod,
        merchant: expense.merchant ?? '',
        location: expense.location ?? '',
        isRecurring: expense.isRecurring,
        recurringFrequency: 'monthly',
        isSplit: Boolean(m),
        splitTotal: m ? (m[1] ?? '').replace(/,/g, '') : '',
        splitPeople: m ? (m[2] ?? '2') : '2',
      })
      if (m) setShowMore(true)
    } else {
      form.reset(defaults(defaultDate ?? new Date()))
    }
  }, [open, expense, defaultDate, form])

  const [isSplit, splitTotal, splitPeople] = form.watch(['isSplit', 'splitTotal', 'splitPeople'])

  useEffect(() => {
    if (!isSplit) return
    const share = shareMinor(splitTotal, splitPeople)
    const next = share === null ? '' : toMajorString(share)
    if (form.getValues('amount') !== next) form.setValue('amount', next, { shouldDirty: true })
  }, [isSplit, splitTotal, splitPeople, form])

  const onSubmit = (v: FormValues) => {
    const share = v.isSplit ? shareMinor(v.splitTotal, v.splitPeople) : null
    const splitPrefix = v.isSplit
      ? `Split: ${currencySymbol(currency)}${(toMinor(v.splitTotal) / 100).toFixed(2)} / ${Number(v.splitPeople)}`
      : ''
    const input = {
      amount: share ?? toMinor(v.amount),
      title: v.title.trim(),
      categoryId: v.categoryId,
      occurredAt: new Date(`${v.date}T${v.time}`).toISOString(),
      note: [splitPrefix, v.note.trim()].filter(Boolean).join(' · ') || undefined,
      paymentMethod: v.paymentMethod as PaymentMethod,
      merchant: v.merchant.trim() || undefined,
      location: v.location.trim() || undefined,
      isRecurring: v.isRecurring,
    }
    const store = useDataStore.getState()
    if (expense) store.updateExpense(expense.id, input)
    else {
      const created = store.addExpense(input)
      if (v.isRecurring) {
        const rule = store.addRecurringRule({
          amount: input.amount,
          title: input.title,
          note: input.note,
          categoryId: input.categoryId,
          paymentMethod: input.paymentMethod,
          merchant: input.merchant,
          frequency: v.recurringFrequency,
        })
        store.updateExpense(created.id, { recurringRuleId: rule.id })
      }
    }
    const keepOpen = keepOpenRef.current && !expense
    keepOpenRef.current = false
    if (keepOpen) {
      form.reset({
        ...defaults(new Date(`${v.date}T${v.time}`)),
        categoryId: v.categoryId,
        paymentMethod: v.paymentMethod,
      })
      form.setFocus('amount')
    } else {
      closeExpenseSheet()
    }

    const now = new Date()
    const summary = getBudgetSummary(
      useDataStore.getState().expenses,
      useDataStore.getState().budgets[monthKey(now)]?.amount,
      now,
    )
    toast(
      summary.status === 'over'
        ? `Saved — you're over budget by ${formatMoney(summary.overspent, currency)}`
        : `Saved — spent ${formatMoney(summary.spentToday, currency)} of ${formatMoney(summary.dailyLimit, currency)} today`,
      summary.status === 'over' ? 'error' : 'success',
    )
  }

  // Both destructured here (not just `.errors`) so react-hook-form's
  // lazily-tracked formState Proxy actually subscribes to `isDirty` — a key
  // only starts reflecting live updates once read during render. Reading it
  // only inside onOpenChange below (an event callback, not render) left it
  // permanently stale, silently defeating the discard-confirmation guard.
  const { errors: err, isDirty } = form.formState

  useEffect(() => {
    if (err.time || err.splitTotal || err.splitPeople) setShowMore(true)
  }, [err.time, err.splitTotal, err.splitPeople])

  return (
    <>
    <Sheet
      open={open}
      onOpenChange={(o) => {
        if (o) return
        if (isDirty) {
          setConfirmDiscard(true)
          return
        }
        closeExpenseSheet()
      }}
    >
      <SheetContent title={editing ? 'Edit expense' : 'Add expense'}>
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-5 pt-2">
          <div>
            <Label htmlFor="amount">Amount</Label>
            <div className="relative mt-1.5">
              <span className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-2xl font-semibold text-muted-foreground">
                {currencySymbol(currency)}
              </span>
              <Input
                id="amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0"
                readOnly={isSplit}
                placeholder="0"
                autoFocus={!editing}
                className="tnum h-16 pl-10 text-3xl font-bold"
                {...form.register('amount')}
              />
            </div>
            {isSplit && <p className="mt-1 text-[12px] text-muted-foreground">Your share of the split bill</p>}
            {err.amount && <p className="mt-1 text-[12px] text-destructive">{err.amount.message}</p>}
          </div>

          <div>
            <Label>Category</Label>
            <Controller
              control={form.control}
              name="categoryId"
              render={({ field }) => (
                <div className="mt-2 grid grid-cols-5 gap-2">
                  {categories
                    .slice()
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => field.onChange(c.id)}
                        aria-pressed={field.value === c.id}
                        className={cn(
                          'flex flex-col items-center gap-1 rounded-xl p-1.5 pt-2 transition-all',
                          field.value === c.id
                            ? 'bg-primary/10 ring-2 ring-primary'
                            : 'hover:bg-muted',
                        )}
                      >
                        <CategoryIcon category={c} size="sm" />
                        <span className="w-full truncate text-center text-[10px] font-medium tracking-[0.02em]">
                          {c.name}
                        </span>
                      </button>
                    ))}
                </div>
              )}
            />
            {err.categoryId && (
              <p className="mt-1 text-[12px] text-destructive">{err.categoryId.message}</p>
            )}
            <button
              type="button"
              onClick={() => {
                closeExpenseSheet()
                navigate('/categories')
              }}
              className="mt-1.5 text-[12px] font-medium text-primary"
            >
              Manage categories
            </button>
          </div>

          <div>
            <Label htmlFor="title">Title</Label>
            <Input
              id="title"
              placeholder="e.g. Lunch from McD"
              className="mt-1.5"
              {...form.register('title')}
            />
            {err.title && <p className="mt-1 text-[12px] text-destructive">{err.title.message}</p>}
          </div>

          <div>
            <Label htmlFor="date">Date</Label>
            <Input
              id="date"
              type="date"
              max={format(new Date(), 'yyyy-MM-dd')}
              className="mt-1.5"
              {...form.register('date')}
            />
            {err.date && <p className="mt-1 text-[12px] text-destructive">{err.date.message}</p>}
          </div>

          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className="flex items-center gap-1.5 text-[13px] font-medium text-primary"
            aria-expanded={showMore}
          >
            <Settings2 className="size-3.5" />
            More details
            <ChevronDown className={cn('size-3.5 transition-transform', showMore && 'rotate-180')} />
          </button>

          {showMore && (
            <div className="animate-fade-in space-y-4">
              <div>
                <Label htmlFor="time">Time</Label>
                <Input id="time" type="time" className="mt-1.5" {...form.register('time')} />
                {err.time && <p className="mt-1 text-[12px] text-destructive">{err.time.message}</p>}
              </div>

              <div>
                <Label>Payment method</Label>
                <Controller
                  control={form.control}
                  name="paymentMethod"
                  render={({ field }) => (
                    <div className="mt-2 grid grid-cols-3 gap-2">
                      {PAYMENT_METHODS.map((p) => (
                        <button
                          key={p.value}
                          type="button"
                          onClick={() => field.onChange(p.value)}
                          aria-pressed={field.value === p.value}
                          className={cn(
                            'h-9 rounded-lg text-[12px] font-medium transition-all',
                            field.value === p.value
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted text-muted-foreground hover:text-foreground',
                          )}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  )}
                />
              </div>

              <div>
                <Label htmlFor="note">Note</Label>
                <Textarea
                  id="note"
                  placeholder="Anything worth remembering?"
                  className="mt-1.5"
                  {...form.register('note')}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <Label htmlFor="merchant">Merchant</Label>
                  <Input id="merchant" placeholder="Optional" className="mt-1.5" {...form.register('merchant')} />
                </div>
                <div>
                  <Label htmlFor="location">Location</Label>
                  <Input id="location" placeholder="Optional" className="mt-1.5" {...form.register('location')} />
                </div>
              </div>

              <div className="flex items-center justify-between rounded-xl bg-muted/60 px-4 py-3">
                <div>
                  <p className="text-[14px] font-medium">Split bill</p>
                  <p className="text-[12px] text-muted-foreground">Your share of a shared bill</p>
                </div>
                <Controller
                  control={form.control}
                  name="isSplit"
                  render={({ field }) => (
                    <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Split" />
                  )}
                />
              </div>

              {isSplit && (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="splitTotal">Total bill</Label>
                    <Input
                      id="splitTotal"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      className="mt-1.5"
                      {...form.register('splitTotal')}
                    />
                    {err.splitTotal && (
                      <p className="mt-1 text-[12px] text-destructive">{err.splitTotal.message}</p>
                    )}
                  </div>
                  <div>
                    <Label htmlFor="splitPeople">People</Label>
                    <Input
                      id="splitPeople"
                      type="number"
                      inputMode="numeric"
                      min="2"
                      step="1"
                      className="mt-1.5"
                      {...form.register('splitPeople')}
                    />
                    {err.splitPeople && (
                      <p className="mt-1 text-[12px] text-destructive">{err.splitPeople.message}</p>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between rounded-xl bg-muted/60 px-4 py-3">
                <div>
                  <p className="text-[14px] font-medium">Recurring expense</p>
                  <p className="text-[12px] text-muted-foreground">Auto-log on a schedule</p>
                </div>
                <Controller
                  control={form.control}
                  name="isRecurring"
                  render={({ field }) => (
                    <Switch checked={field.value} onCheckedChange={field.onChange} aria-label="Recurring" />
                  )}
                />
              </div>

              {form.watch('isRecurring') && !editing && (
                <div>
                  <Label htmlFor="recurringFrequency">Repeat</Label>
                  <Controller
                    control={form.control}
                    name="recurringFrequency"
                    render={({ field }) => (
                      <select
                        id="recurringFrequency"
                        className="mt-1.5 flex h-10 w-full rounded-xl border border-input bg-background px-3 text-[14px]"
                        value={field.value}
                        onChange={field.onChange}
                      >
                        <option value="daily">Every day</option>
                        <option value="weekly">Every week</option>
                        <option value="monthly">Every month</option>
                      </select>
                    )}
                  />
                </div>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Button
              type="submit"
              size="lg"
              className="w-full"
              disabled={form.formState.isSubmitting}
              onClick={() => {
                keepOpenRef.current = false
              }}
            >
              {editing ? 'Save changes' : 'Add expense'}
            </Button>
            {!editing && (
              <Button
                type="submit"
                variant="outline"
                className="w-full"
                disabled={form.formState.isSubmitting}
                onClick={() => {
                  keepOpenRef.current = true
                }}
              >
                Save &amp; add another
              </Button>
            )}
          </div>
        </form>
      </SheetContent>
    </Sheet>

    <ConfirmDialog
      open={confirmDiscard}
      onOpenChange={setConfirmDiscard}
      title="Discard this expense?"
      description="Your changes haven't been saved."
      confirmLabel="Discard"
      onConfirm={() => {
        setConfirmDiscard(false)
        closeExpenseSheet()
      }}
    />
    </>
  )
}
