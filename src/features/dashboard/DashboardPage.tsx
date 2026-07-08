import { format } from 'date-fns'
import {
  CalendarClock,
  PiggyBank,
  Plus,
  Search,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/shared/EmptyState'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { ExpenseCard } from '@/features/expenses/ExpenseCard'
import { getBudgetSummary } from '@/lib/budget'
import { cn } from '@/lib/cn'
import { isExpenseOn, monthKey } from '@/lib/dates'
import { formatMoney } from '@/lib/money'
import { useNow } from '@/hooks/useNow'
import { displayName, useAuthStore } from '@/stores/useAuthStore'
import { useDataStore } from '@/stores/useDataStore'
import { useSettingsStore } from '@/stores/useSettingsStore'
import { useUiStore } from '@/stores/useUiStore'

function StatCard({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: LucideIcon
  label: string
  value: string
  tone?: 'positive' | 'negative'
}) {
  return (
    <Card className="p-4">
      <div className="flex items-center gap-1.5 text-muted-foreground">
        <Icon className="size-3.5" />
        <span className="text-[11px] font-medium tracking-wide uppercase">{label}</span>
      </div>
      <p
        className={cn(
          'tnum mt-1.5 text-[19px] font-bold',
          tone === 'positive' && 'text-primary',
          tone === 'negative' && 'text-destructive',
        )}
      >
        {value}
      </p>
    </Card>
  )
}

export default function DashboardPage() {
  const now = useNow()
  const expenses = useDataStore((s) => s.expenses)
  const budget = useDataStore((s) => s.budgets[monthKey(now)]?.amount)
  const currency = useSettingsStore((s) => s.currency)
  const name = useAuthStore(displayName)
  const openExpenseSheet = useUiStore((s) => s.openExpenseSheet)

  const summary = useMemo(() => getBudgetSummary(expenses, budget, now), [expenses, budget, now])
  const todayExpenses = useMemo(
    () =>
      expenses
        .filter((e) => isExpenseOn(e.occurredAt, now))
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    [expenses, now],
  )

  const over = summary.status === 'over'

  return (
    <div className="space-y-5">
      <header className="flex items-center justify-between">
        <div>
          <p className="text-[13px] text-muted-foreground">{format(now, 'EEEE, d MMMM')}</p>
          <h1 className="text-[22px] font-bold tracking-tight">Hi, {name.split(' ')[0]}</h1>
        </div>
        <Link
          to="/search"
          aria-label="Search expenses"
          className="flex size-10 items-center justify-center rounded-full bg-card shadow-soft"
        >
          <Search className="size-4.5 text-muted-foreground" />
        </Link>
      </header>

      {/* Budget hero — the product's headline number */}
      <section
        aria-label="Daily safe spend"
        className={cn(
          'rounded-card p-5 text-white shadow-soft',
          over
            ? 'bg-gradient-to-br from-rose-600 to-red-700'
            : 'bg-gradient-to-br from-teal-600 to-emerald-700',
        )}
      >
        <p className="text-[13px] font-medium text-white/80">
          {over ? "You've exceeded your monthly budget by" : 'You can safely spend'}
        </p>
        <p className="tnum mt-1 text-[40px] leading-none font-bold tracking-tight">
          {over ? formatMoney(summary.overspent, currency) : formatMoney(summary.dailyLimit, currency)}
          {!over && <span className="text-[17px] font-semibold text-white/70"> /day</span>}
        </p>
        <p className="mt-2 text-[13px] text-white/80">
          {over
            ? 'Try a few no-spend days to recover.'
            : `${formatMoney(summary.remainingBudget, currency)} left · ${summary.remainingDays} ${summary.remainingDays === 1 ? 'day' : 'days'} to go`}
        </p>
        <p className="tnum mt-1 text-[13px] font-medium text-white/90">
          Spent today {formatMoney(summary.spentToday, currency)} / {formatMoney(summary.dailyLimit, currency)}
        </p>
        <div className="mt-4">
          <Progress
            value={summary.utilization}
            aria-label="Monthly budget used"
            className="bg-white/20"
            barClassName={cn('bg-white', summary.status === 'warning' && 'bg-amber-300')}
          />
          <div className="mt-1.5 flex justify-between text-[11px] font-medium text-white/70">
            <span>{Math.round(summary.utilization * 100)}% of budget used</span>
            <span className="tnum">
              {formatMoney(summary.spentMonth, currency)} / {formatMoney(summary.budget, currency)}
            </span>
          </div>
        </div>
      </section>

      <section aria-label="Month overview" className="grid grid-cols-2 gap-3">
        <StatCard icon={Wallet} label="Monthly budget" value={formatMoney(summary.budget, currency)} />
        <StatCard
          icon={PiggyBank}
          label="Savings"
          value={formatMoney(summary.savings, currency)}
          tone={summary.savings >= 0 ? 'positive' : 'negative'}
        />
        <StatCard
          icon={CalendarClock}
          label="Days remaining"
          value={String(summary.remainingDays)}
        />
        {over ? (
          <StatCard
            icon={TrendingDown}
            label="Overspent"
            value={formatMoney(summary.overspent, currency)}
            tone="negative"
          />
        ) : (
          <StatCard
            icon={TrendingUp}
            label="On pace to save"
            value={formatMoney(summary.projectedSavings, currency)}
          />
        )}
      </section>

      <section aria-label="Today's expenses">
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="text-[17px] font-semibold">Today</h2>
          {todayExpenses.length > 0 && (
            <span className="tnum text-[13px] font-medium text-muted-foreground">
              {formatMoney(summary.spentToday, currency)}
            </span>
          )}
        </div>
        {todayExpenses.length === 0 ? (
          <EmptyState
            icon={PiggyBank}
            title="Nothing spent today 🎉"
            description={
              over
                ? 'A no-spend day is exactly what the budget needs.'
                : `Your daily limit is ${formatMoney(summary.dailyLimit, currency)} — log expenses as you go.`
            }
            action={
              <Button onClick={() => openExpenseSheet()}>
                <Plus /> Add your first expense
              </Button>
            }
          />
        ) : (
          <div className="space-y-2.5">
            {todayExpenses.map((e) => (
              <ExpenseCard key={e.id} expense={e} />
            ))}
          </div>
        )}
      </section>
    </div>
  )
}
