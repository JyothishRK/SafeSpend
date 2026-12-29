import { ChevronLeft, ListFilter, SearchX, Search as SearchIcon } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '@/molecules/EmptyState'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { Select } from '@/atoms/select'
import { PAYMENT_METHODS } from '@/constants/payments'
import { ExpenseCard } from '@/organisms/expenses/ExpenseCard'
import { cn } from '@/shared/lib/cn'
import { friendlyDay, localDayKey } from '@/shared/lib/dates'
import { formatMoney, toMinor } from '@/shared/lib/money'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'

export default function SearchPage() {
  const expenses = useDataStore((s) => s.expenses)
  const categories = useDataStore((s) => s.categories)
  const currency = useSettingsStore((s) => s.currency)

  const [q, setQ] = useState('')
  const [showFilters, setShowFilters] = useState(false)
  const [categoryId, setCategoryId] = useState('')
  const [paymentMethod, setPaymentMethod] = useState('')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [minAmount, setMinAmount] = useState('')
  const [maxAmount, setMaxAmount] = useState('')
  const [searchParams] = useSearchParams()

  useEffect(() => {
    const category = searchParams.get('category')
    if (category) {
      setCategoryId(category)
      setShowFilters(true)
    }
    // Only read the URL param on first mount — after that, filters are user-driven.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const activeFilters = [categoryId, paymentMethod, from, to, minAmount, maxAmount].filter(
    Boolean,
  ).length

  const results = useMemo(() => {
    const needle = q.trim().toLowerCase()
    return expenses
      .filter((e) => {
        if (
          needle &&
          ![e.title, e.note, e.merchant, e.location]
            .filter(Boolean)
            .some((s) => s!.toLowerCase().includes(needle))
        )
          return false
        if (categoryId && e.categoryId !== categoryId) return false
        if (paymentMethod && e.paymentMethod !== paymentMethod) return false
        if (from && localDayKey(e.occurredAt) < from) return false
        if (to && localDayKey(e.occurredAt) > to) return false
        if (minAmount && e.amount < toMinor(minAmount, currency)) return false
        if (maxAmount && e.amount > toMinor(maxAmount, currency)) return false
        return true
      })
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  }, [expenses, q, categoryId, paymentMethod, from, to, minAmount, maxAmount, currency])

  const total = results.reduce((s, e) => s + e.amount, 0)

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2">
        <Link
          to="/"
          aria-label="Back"
          className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-4 size-4.5 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            placeholder="Search title, note, merchant…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="h-12 border-transparent bg-muted pl-11 text-[16px]"
            aria-label="Search expenses"
          />
        </div>
        <button
          onClick={() => setShowFilters((v) => !v)}
          aria-label="Filters"
          aria-expanded={showFilters}
          className={cn(
            'relative flex size-12 shrink-0 items-center justify-center rounded-xl bg-muted text-muted-foreground transition-colors',
            (showFilters || activeFilters > 0) && 'bg-foreground text-background',
          )}
        >
          <ListFilter className="size-4.5" />
          {activeFilters > 0 && (
            <span className="absolute -top-1 -right-1 flex size-4.5 items-center justify-center rounded-full bg-primary tnum text-[10px] font-bold text-primary-foreground">
              {activeFilters}
            </span>
          )}
        </button>
      </div>

      {showFilters && (
        <div className="animate-fade-in space-y-4 border-b border-border pb-5">
          <div className="grid grid-cols-2 gap-x-3 gap-y-4">
            <div>
              <Label>Category</Label>
              <Select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="mt-1.5">
                <option value="">Any</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>Payment</Label>
              <Select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="mt-1.5"
              >
                <option value="">Any</option>
                {PAYMENT_METHODS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label>From</Label>
              <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="mt-1.5" />
            </div>
            <div>
              <Label>To</Label>
              <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} className="mt-1.5" />
            </div>
            <div>
              <Label>Min amount</Label>
              <Input
                type="number"
                inputMode="decimal"
                placeholder="0"
                value={minAmount}
                onChange={(e) => setMinAmount(e.target.value)}
                className="mt-1.5"
              />
            </div>
            <div>
              <Label>Max amount</Label>
              <Input
                type="number"
                inputMode="decimal"
                placeholder="Any"
                value={maxAmount}
                onChange={(e) => setMaxAmount(e.target.value)}
                className="mt-1.5"
              />
            </div>
          </div>
          {activeFilters > 0 && (
            <button
              onClick={() => {
                setCategoryId('')
                setPaymentMethod('')
                setFrom('')
                setTo('')
                setMinAmount('')
                setMaxAmount('')
              }}
              className="-my-2 flex min-h-11 items-center text-[13px] font-medium text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {results.length > 0 && (
        <div>
          <span className="eyebrow block">
            {results.length} {results.length === 1 ? 'expense' : 'expenses'}
          </span>
          <span className="num-display mt-2 block text-[32px]">{formatMoney(total, currency)}</span>
        </div>
      )}

      {results.length === 0 ? (
        <EmptyState
          icon={SearchX}
          title={expenses.length === 0 ? 'Nothing to search yet' : 'No matches'}
          description={
            expenses.length === 0
              ? 'Add a few expenses first, then find them here.'
              : 'Try a different keyword or loosen the filters.'
          }
        />
      ) : (
        <div>
          <AnimatePresence initial={false}>
            {results.map((e) => (
              <ExpenseCard key={e.id} expense={e} meta={friendlyDay(e.occurredAt)} />
            ))}
          </AnimatePresence>
        </div>
      )}
    </div>
  )
}
