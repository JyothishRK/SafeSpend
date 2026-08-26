import { ChevronLeft, ListFilter, SearchX, Search as SearchIcon } from 'lucide-react'
import { AnimatePresence } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '@/components/shared/EmptyState'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select } from '@/components/ui/select'
import { PAYMENT_METHODS } from '@/constants/payments'
import { ExpenseCard } from '@/features/expenses/ExpenseCard'
import { cn } from '@/lib/cn'
import { friendlyDay, localDayKey } from '@/lib/dates'
import { formatMoney, toMinor } from '@/lib/money'
import { useDataStore } from '@/stores/useDataStore'
import { useSettingsStore } from '@/stores/useSettingsStore'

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
        if (minAmount && e.amount < toMinor(minAmount)) return false
        if (maxAmount && e.amount > toMinor(maxAmount)) return false
        return true
      })
      .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt))
  }, [expenses, q, categoryId, paymentMethod, from, to, minAmount, maxAmount])

  const total = results.reduce((s, e) => s + e.amount, 0)

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <Link
          to="/"
          aria-label="Back"
          className="-ml-2 flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <ChevronLeft className="size-5" />
        </Link>
        <div className="relative flex-1">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            placeholder="Search title, note, merchant…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="pl-10"
            aria-label="Search expenses"
          />
        </div>
        <button
          onClick={() => setShowFilters((v) => !v)}
          aria-label="Filters"
          aria-expanded={showFilters}
          className={cn(
            'relative flex size-11 shrink-0 items-center justify-center rounded-xl border border-input bg-card',
            (showFilters || activeFilters > 0) && 'border-primary text-primary',
          )}
        >
          <ListFilter className="size-4.5" />
          {activeFilters > 0 && (
            <span className="absolute -top-1 -right-1 flex size-4.5 items-center justify-center rounded-full bg-primary text-[10px] font-bold text-primary-foreground">
              {activeFilters}
            </span>
          )}
        </button>
      </div>

      {showFilters && (
        <div className="animate-fade-in space-y-3 rounded-card border bg-card p-4 shadow-soft">
          <div className="grid grid-cols-2 gap-3">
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
              className="text-[13px] font-medium text-primary"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {results.length > 0 && (
        <div className="flex items-center justify-between">
          <span className="text-[13px] text-muted-foreground">
            {results.length} {results.length === 1 ? 'expense' : 'expenses'}
          </span>
          <Badge variant="muted" className="tnum">
            {formatMoney(total, currency)}
          </Badge>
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
        <div className="space-y-2.5">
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
