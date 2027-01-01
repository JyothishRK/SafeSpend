import { zodResolver } from '@hookform/resolvers/zod'
import { format } from 'date-fns'
import { CalendarClock, ChevronDown, ChevronRight, Settings2 } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { useNavigate } from 'react-router-dom'
import { z } from '@/shared/lib/zod'
import { CategoryIcon } from '@/molecules/CategoryIcon'
import { ConfirmDialog } from '@/molecules/ConfirmDialog'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { Switch } from '@/atoms/switch'
import { Textarea } from '@/atoms/textarea'
import { ManageRecurringSheet } from './ManageRecurringSheet'
import { defaultPaymentMethod, PAYMENT_METHODS } from '@/constants/payments'
import { floorToWholeUnit, getBudgetSummary } from '@/shared/lib/budget'
import { cn } from '@/shared/lib/cn'
import { monthKey } from '@/shared/lib/dates'
import { SPRING_SNAPPY } from '@/shared/lib/motion'
import { fitText } from '@/shared/lib/fitText'
import { amountProblem, currencySymbol, formatMoney, hasThreeDecimals, toMajorString, toMinor } from '@/shared/lib/money'
import { suggestExpenses, type ExpenseSuggestion } from '@/shared/lib/suggest'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { toast } from '@/shared/stores/useToastStore'
import { useUiStore } from '@/shared/stores/useUiStore'
import type { Expense, PaymentMethod, RecurringFrequency } from '@/types'

// Capped at 12, not 30: the server's rule schema rejects anything higher.
const MAX_INTERVAL = 12
const INTERVAL_ERROR = `Enter a whole number from 1 to ${MAX_INTERVAL}`
const validInterval = (v: string) => /^\d+$/.test(v) && Number(v) >= 1 && Number(v) <= MAX_INTERVAL

const baseSchema = z.object({
  amount: z.string().min(1, 'Enter an amount'),
  title: z.string().trim().min(1, 'Give it a short title'),
  categoryId: z.string().min(1, 'Pick a category'),
  date: z.string().min(1, 'Pick a date'),
  time: z.string().min(1, 'Pick a time'),
  note: z.string(),
  paymentMethod: z.enum(['cash', 'upi', 'card', 'netbanking', 'wallet', 'other']),
  merchant: z.string(),
  location: z.string(),
  isRecurring: z.boolean(),
  recurringFrequency: z.enum(['daily', 'weekly', 'monthly']),
  recurringInterval: z.string(),
  isSplit: z.boolean(),
  splitTotal: z.string(),
  splitPeople: z.string(),
})

type FormValues = z.infer<typeof baseSchema>

/** The amount's own validity depends on the account's currency (a third decimal in some). */
function makeSchema(currency: string) {
  return baseSchema.superRefine((v, ctx) => {
    const problem = v.amount && amountProblem(toMinor(v.amount, currency))
    if (problem) ctx.addIssue({ code: 'custom', message: problem, path: ['amount'] })
    if (v.isSplit) {
      if (!(Number.parseFloat(v.splitTotal) > 0)) {
        ctx.addIssue({ code: 'custom', message: 'Enter the total bill', path: ['splitTotal'] })
      }
      if (!/^\d+$/.test(v.splitPeople) || Number(v.splitPeople) < 2) {
        ctx.addIssue({ code: 'custom', message: 'At least 2 people', path: ['splitPeople'] })
      }
    }
    if (v.isRecurring && !validInterval(v.recurringInterval)) {
      ctx.addIssue({ code: 'custom', message: INTERVAL_ERROR, path: ['recurringInterval'] })
    }
    if (new Date(`${v.date}T${v.time}`) > new Date()) {
      ctx.addIssue({ code: 'custom', message: "Future dates aren't allowed", path: ['date'] })
      ctx.addIssue({ code: 'custom', message: "Future dates aren't allowed", path: ['time'] })
    }
  })
}

// Hairline form rows: label left, borderless value right.
const ROW = 'flex min-h-12 items-center gap-3 border-b border-border transition-colors focus-within:border-ring'
const TOGGLE_ROW = 'flex min-h-16 items-center justify-between gap-3 border-b border-border py-2'
const ROW_LABEL = 'shrink-0 text-[14px]'
const FIELD =
  'h-12 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 text-right focus-visible:ring-0'
const SELECT =
  'h-11 rounded-xl bg-muted px-3 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-ring/30'
const ERROR = 'mt-1 text-[12px] text-destructive'

const INTERVAL_UNIT: Record<RecurringFrequency, string> = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
}

const SPLIT_NOTE = /^Split: \D*([\d,.]+) \/ (\d+)(?: · ([\s\S]*))?$/

/** Your share of a bill in minor units, or null while the split fields are incomplete. */
function shareMinor(total: string, people: string, currency: string): number | null {
  const t = toMinor(total, currency)
  if (!(t > 0) || !/^\d+$/.test(people) || Number(people) < 2) return null
  return Math.round(t / Number(people))
}

function defaults(date: Date, paymentMethod: PaymentMethod): FormValues {
  return {
    amount: '',
    title: '',
    categoryId: '',
    date: format(date, 'yyyy-MM-dd'),
    time: format(date, 'HH:mm'),
    note: '',
    paymentMethod,
    merchant: '',
    location: '',
    isRecurring: false,
    recurringFrequency: 'monthly' as RecurringFrequency,
    recurringInterval: '1',
    isSplit: false,
    splitTotal: '',
    splitPeople: '2',
  }
}

export function ExpenseFormSheet() {
  const { open, expense, defaultDate } = useUiStore((s) => s.expenseSheet)
  const closeExpenseSheet = useUiStore((s) => s.closeExpenseSheet)
  const categories = useDataStore((s) => s.categories)
  const recurringRule = useDataStore((s) =>
    expense?.recurringRuleId ? s.recurringRules.find((r) => r.id === expense.recurringRuleId) : undefined,
  )
  const currency = useSettingsStore((s) => s.currency)
  const navigate = useNavigate()
  const [showMore, setShowMore] = useState(false)
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [manageRecurringOpen, setManageRecurringOpen] = useState(false)
  const editing = Boolean(expense)
  const keepOpenRef = useRef(false)
  const amountRef = useRef<HTMLInputElement | null>(null)

  const form = useForm<FormValues>({
    resolver: zodResolver(useMemo(() => makeSchema(currency), [currency])),
    defaultValues: defaults(new Date(), defaultPaymentMethod(currency)),
  })

  useEffect(() => {
    if (!open) return
    setShowMore(false)
    if (expense) {
      const d = new Date(expense.occurredAt)
      const m = SPLIT_NOTE.exec(expense.note ?? '')
      form.reset({
        amount: toMajorString(expense.amount, currency),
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
        recurringInterval: '1',
        isSplit: Boolean(m),
        splitTotal: m ? (m[1] ?? '').replace(/,/g, '') : '',
        splitPeople: m ? (m[2] ?? '2') : '2',
      })
      if (m) setShowMore(true)
    } else {
      // Read once on open (not subscribed): a background sync must not reset a half-filled form.
      const latest = useDataStore
        .getState()
        .expenses.reduce<Expense | undefined>((a, e) => (!a || e.occurredAt > a.occurredAt ? e : a), undefined)
      const method = latest?.paymentMethod ?? defaultPaymentMethod(useSettingsStore.getState().currency)
      form.reset(defaults(defaultDate ?? new Date(), method))
    }
  }, [open, expense, defaultDate, form, currency])

  const [isSplit, splitTotal, splitPeople] = form.watch(['isSplit', 'splitTotal', 'splitPeople'])

  useEffect(() => {
    if (!isSplit) return
    const share = shareMinor(splitTotal, splitPeople, currency)
    const next = share === null ? '' : toMajorString(share, currency)
    if (form.getValues('amount') !== next) form.setValue('amount', next, { shouldDirty: true, shouldValidate: form.formState.isSubmitted })
  }, [isSplit, splitTotal, splitPeople, form, currency])

  const onSubmit = (v: FormValues) => {
    const share = v.isSplit ? shareMinor(v.splitTotal, v.splitPeople, currency) : null
    const splitPrefix = v.isSplit
      ? `Split: ${currencySymbol(currency)}${(toMinor(v.splitTotal, currency) / 100).toFixed(hasThreeDecimals(currency) ? 3 : 2)} / ${Number(v.splitPeople)}`
      : ''
    const input = {
      amount: share ?? toMinor(v.amount, currency),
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
          interval: Number(v.recurringInterval),
        })
        store.updateExpense(created.id, { recurringRuleId: rule.id })
      }
    }
    const keepOpen = keepOpenRef.current && !expense
    keepOpenRef.current = false
    if (keepOpen) {
      form.reset({
        ...defaults(new Date(`${v.date}T${v.time}`), v.paymentMethod),
        categoryId: v.categoryId,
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
      currency,
    )
    const safeLeft = floorToWholeUnit(summary.safeLeftToday)
    toast(
      summary.status === 'over'
        ? `Saved — you're over budget by ${formatMoney(summary.overspent, currency)}`
        : safeLeft >= 0
          ? `Saved — ${formatMoney(safeLeft, currency)} still safe to spend today`
          : "Saved — today's allowance is used up",
      summary.status === 'over' ? 'error' : 'success',
    )
  }

  // Both destructured here (not just `.errors`) so react-hook-form's
  // lazily-tracked formState Proxy actually subscribes to `isDirty` — a key
  // only starts reflecting live updates once read during render. Reading it
  // only inside onOpenChange below (an event callback, not render) left it
  // permanently stale, silently defeating the discard-confirmation guard.
  const { errors: err, isDirty, isSubmitted } = form.formState

  useEffect(() => {
    if (err.time || err.splitTotal || err.splitPeople || err.recurringInterval) setShowMore(true)
  }, [err.time, err.splitTotal, err.splitPeople, err.recurringInterval])

  const reduceMotion = useReducedMotion()
  const amountValue = form.watch('amount')
  const { ref: amountFieldRef, ...amountField } = form.register('amount')

  const expenses = useDataStore((s) => s.expenses)
  const titleValue = form.watch('title')
  const suggestions = useMemo(
    () => (editing ? [] : suggestExpenses(expenses, titleValue)),
    [editing, expenses, titleValue],
  )
  const applySuggestion = (s: ExpenseSuggestion) => {
    const opts = { shouldDirty: true, shouldValidate: isSubmitted }
    form.setValue('title', s.title, opts)
    form.setValue('categoryId', s.categoryId, opts)
    form.setValue('paymentMethod', s.paymentMethod, opts)
    form.setValue('merchant', s.merchant ?? '', opts)
    // Never overwrite a typed amount, and split bills compute their own.
    if (!form.getValues('isSplit') && !form.getValues('amount')) {
      form.setValue('amount', toMajorString(s.amount, currency), opts)
    }
  }
  const tap = reduceMotion ? undefined : { scale: 0.97 }
  const reveal = reduceMotion ? { duration: 0 } : SPRING_SNAPPY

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
      <SheetContent
        title={editing ? 'Edit expense' : 'Add expense'}
        onOpenAutoFocus={(e) => {
          if (editing) return
          e.preventDefault()
          amountRef.current?.focus()
        }}
      >
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="pt-2">
          <div className="@container pt-2 pb-6 text-center">
            <Label htmlFor="amount" className="eyebrow text-[11px]">
              Amount
            </Label>
            <div className="mt-2 flex items-baseline justify-center gap-1.5">
              <span className="num-display pointer-events-none text-[28px] text-muted-foreground">
                {currencySymbol(currency)}
              </span>
              <Input
                id="amount"
                type="number"
                inputMode="decimal"
                step={hasThreeDecimals(currency) ? '0.001' : '0.01'}
                min="0"
                readOnly={isSplit}
                placeholder="0"
                // Sized to its content so symbol + figure centre as one unit.
                style={{ width: `${Math.max(amountValue.length, 1) + 0.5}ch`, ...fitText(amountValue.length + 3, 52) }}
                className="num-display h-16 max-w-[calc(100%-2.5rem)] min-w-0 [appearance:textfield] rounded-none border-0 bg-transparent px-0 caret-primary placeholder:text-muted-foreground/50 focus-visible:ring-0 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                {...amountField}
                ref={(el) => {
                  amountFieldRef(el)
                  amountRef.current = el
                }}
              />
            </div>
            {isSplit && <p className="mt-1 text-[12px] text-muted-foreground">Your share of the split bill</p>}
            {err.amount && <p role="alert" className={ERROR}>{err.amount.message}</p>}
          </div>

          <div className="pb-2">
            <Label className="eyebrow text-[11px]">Category</Label>
            <Controller
              control={form.control}
              name="categoryId"
              render={({ field }) => (
                <div className="mt-2 grid grid-cols-5 gap-1.5">
                  {categories
                    .slice()
                    .sort((a, b) => a.sortOrder - b.sortOrder)
                    .map((c) => (
                      <motion.button
                        key={c.id}
                        type="button"
                        onClick={() => field.onChange(c.id)}
                        aria-pressed={field.value === c.id}
                        whileTap={tap}
                        transition={SPRING_SNAPPY}
                        className={cn(
                          'flex min-h-16 flex-col items-center gap-1.5 rounded-xl px-1 py-2 transition-colors',
                          field.value === c.id
                            ? 'bg-primary/10 text-foreground ring-2 ring-primary ring-inset'
                            : 'text-muted-foreground hover:bg-muted',
                        )}
                      >
                        <CategoryIcon category={c} size="sm" />
                        <span className="w-full truncate text-center text-[10px] font-medium tracking-[0.02em]">
                          {c.name}
                        </span>
                      </motion.button>
                    ))}
                </div>
              )}
            />
            {err.categoryId && <p className={ERROR}>{err.categoryId.message}</p>}
            <button
              type="button"
              onClick={() => {
                closeExpenseSheet()
                navigate('/categories')
              }}
              className="min-h-11 text-[12px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Manage categories
            </button>
          </div>

          <div className="border-t border-border">
            <div className={ROW}>
              <Label htmlFor="title" className={ROW_LABEL}>
                Title
              </Label>
              <Input id="title" maxLength={120} placeholder="e.g. Lunch from McD" className={FIELD} {...form.register('title')} />
            </div>
            {err.title && <p className={ERROR}>{err.title.message}</p>}
            {suggestions.length > 0 && (
              <div
                role="group"
                aria-label="Suggestions"
                className="-mx-1 flex gap-2 overflow-x-auto border-b border-border px-1 py-2"
              >
                {suggestions.map((s) => (
                  <motion.button
                    key={s.title.toLowerCase()}
                    type="button"
                    aria-label={`Use ${s.title}`}
                    onClick={() => applySuggestion(s)}
                    whileTap={tap}
                    transition={SPRING_SNAPPY}
                    className="flex h-10 max-w-56 shrink-0 items-center gap-1.5 rounded-full bg-muted px-3.5 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    <span className="truncate text-foreground">{s.title}</span>
                    <span className="tnum shrink-0">{formatMoney(s.amount, currency)}</span>
                  </motion.button>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className={ROW}>
              <Label htmlFor="date" className={ROW_LABEL}>
                Date
              </Label>
              <Input
                id="date"
                type="date"
                max={format(new Date(), 'yyyy-MM-dd')}
                className={FIELD}
                {...form.register('date')}
              />
            </div>
            {err.date && <p className={ERROR}>{err.date.message}</p>}
          </div>

          <button
            type="button"
            onClick={() => setShowMore((v) => !v)}
            className="flex min-h-12 w-full items-center gap-2 text-[14px] font-medium text-muted-foreground transition-colors hover:text-foreground"
            aria-expanded={showMore}
          >
            <Settings2 className="size-4" />
            More details
            <ChevronDown
              className={cn(
                'ml-auto size-4 transition-transform motion-reduce:transition-none',
                showMore && 'rotate-180',
              )}
            />
          </button>

          <AnimatePresence initial={false}>
            {showMore && (
              <motion.div
                key="more"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={reveal}
                // Side padding keeps the switches' focus rings from being clipped.
                className="-mx-1 overflow-hidden border-t border-border px-1"
              >
                <div>
                  <div className={ROW}>
                    <Label htmlFor="time" className={ROW_LABEL}>
                      Time
                    </Label>
                    <Input id="time" type="time" className={FIELD} {...form.register('time')} />
                  </div>
                  {err.time && <p className={ERROR}>{err.time.message}</p>}
                </div>

                <div className="border-b border-border py-3">
                  <Label className="text-[14px]">Payment method</Label>
                  <Controller
                    control={form.control}
                    name="paymentMethod"
                    render={({ field }) => (
                      <div className="mt-2.5 grid grid-cols-3 gap-2">
                        {PAYMENT_METHODS.map((p) => (
                          <motion.button
                            key={p.value}
                            type="button"
                            onClick={() => field.onChange(p.value)}
                            aria-pressed={field.value === p.value}
                            whileTap={tap}
                            transition={SPRING_SNAPPY}
                            className={cn(
                              'h-11 rounded-full text-[13px] font-medium transition-colors',
                              field.value === p.value
                                ? 'bg-foreground text-background'
                                : 'bg-muted text-muted-foreground hover:text-foreground',
                            )}
                          >
                            {p.label}
                          </motion.button>
                        ))}
                      </div>
                    )}
                  />
                </div>

                <div className="border-b border-border py-3 transition-colors focus-within:border-ring">
                  <Label htmlFor="note" className="text-[14px]">
                    Note
                  </Label>
                  <Textarea
                    id="note"
                    maxLength={500}
                    placeholder="Anything worth remembering?"
                    className="mt-1 min-h-14 rounded-none border-0 bg-transparent px-0 py-1 focus-visible:ring-0"
                    {...form.register('note')}
                  />
                </div>

                <div className={ROW}>
                  <Label htmlFor="merchant" className={ROW_LABEL}>
                    Merchant
                  </Label>
                  <Input id="merchant" maxLength={120} placeholder="Optional" className={FIELD} {...form.register('merchant')} />
                </div>
                <div className={ROW}>
                  <Label htmlFor="location" className={ROW_LABEL}>
                    Location
                  </Label>
                  <Input id="location" maxLength={120} placeholder="Optional" className={FIELD} {...form.register('location')} />
                </div>

                <div className={TOGGLE_ROW}>
                  <div>
                    <p className="text-[15px] font-medium">Split bill</p>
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
                  <>
                    <div>
                      <div className={ROW}>
                        <Label htmlFor="splitTotal" className={ROW_LABEL}>
                          Total bill
                        </Label>
                        <Input
                          id="splitTotal"
                          type="number"
                          inputMode="decimal"
                          step={hasThreeDecimals(currency) ? '0.001' : '0.01'}
                          min="0"
                          className={cn(FIELD, 'tnum')}
                          {...form.register('splitTotal')}
                        />
                      </div>
                      {err.splitTotal && <p className={ERROR}>{err.splitTotal.message}</p>}
                    </div>
                    <div>
                      <div className={ROW}>
                        <Label htmlFor="splitPeople" className={ROW_LABEL}>
                          People
                        </Label>
                        <Input
                          id="splitPeople"
                          type="number"
                          inputMode="numeric"
                          min="2"
                          step="1"
                          className={cn(FIELD, 'tnum')}
                          {...form.register('splitPeople')}
                        />
                      </div>
                      {err.splitPeople && <p className={ERROR}>{err.splitPeople.message}</p>}
                    </div>
                  </>
                )}

                {editing ? (
                  recurringRule && (
                    <button
                      type="button"
                      onClick={() => setManageRecurringOpen(true)}
                      className={`${ROW} w-full justify-between text-left`}
                    >
                      <span className="flex items-center gap-1.5 text-[14px] font-medium">
                        <CalendarClock className="size-3.5 text-muted-foreground" />
                        Manage recurring
                      </span>
                      <ChevronRight className="size-4 text-muted-foreground" />
                    </button>
                  )
                ) : (
                  <div className={TOGGLE_ROW}>
                    <div>
                      <p className="text-[15px] font-medium">Recurring expense</p>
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
                )}

                {form.watch('isRecurring') && !editing && (
                  <>
                  <div className={cn(ROW, 'justify-between')}>
                    <Label htmlFor="recurringFrequency" className={ROW_LABEL}>
                      Repeat
                    </Label>
                    <Controller
                      control={form.control}
                      name="recurringFrequency"
                      render={({ field }) => (
                        <select
                          id="recurringFrequency"
                          className={SELECT}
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
                  <div>
                    <div className={ROW}>
                      <Label htmlFor="recurringInterval" className={ROW_LABEL}>
                        Every
                      </Label>
                      <Input
                        id="recurringInterval"
                        type="number"
                        inputMode="numeric"
                        min="1"
                        max={MAX_INTERVAL}
                        step="1"
                        aria-invalid={Boolean(err.recurringInterval)}
                        className={cn(FIELD, 'tnum')}
                        {...form.register('recurringInterval')}
                      />
                      <span className="shrink-0 text-[14px] text-muted-foreground">
                        {INTERVAL_UNIT[form.watch('recurringFrequency')]}
                        {form.watch('recurringInterval') === '1' ? '' : 's'}
                      </span>
                    </div>
                    {err.recurringInterval && <p className={ERROR}>{err.recurringInterval.message}</p>}
                  </div>
                  </>
                )}
              </motion.div>
            )}
          </AnimatePresence>

          <div className="space-y-1 pt-5">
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
                variant="ghost"
                className="w-full text-muted-foreground"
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

    <ManageRecurringSheet
      ruleId={manageRecurringOpen ? (recurringRule?.id ?? null) : null}
      onClose={() => setManageRecurringOpen(false)}
    />
    </>
  )
}
