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
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'motion/react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '@/molecules/EmptyState'
import { Button } from '@/atoms/button'
import { Card } from '@/atoms/card'
import { Progress } from '@/atoms/progress'
import { BudgetSheet } from '@/organisms/budget/BudgetSheet'
import { ExpenseCard } from '@/organisms/expenses/ExpenseCard'
import { getBudgetSummary } from '@/shared/lib/budget'
import { cn } from '@/shared/lib/cn'
import { isExpenseOn, monthKey } from '@/shared/lib/dates'
import { formatMoney } from '@/shared/lib/money'
import { useNow } from '@/pages/dashboard/useNow'
import { displayName, useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { useUiStore } from '@/shared/stores/useUiStore'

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
    <Card className="glass-card p-4">
      <div className="flex items-center gap-1.5 text-muted-foreground">
        <Icon className="size-3.5" />
        <span className="text-[11px] font-medium tracking-wide uppercase">{label}</span>
      </div>
      <p
        className={cn(
          'tnum mt-1.5 text-[19px] font-bold tracking-[-0.01em]',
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
  const [budgetOpen, setBudgetOpen] = useState(false)

  const summary = useMemo(() => getBudgetSummary(expenses, budget, now), [expenses, budget, now])
  const todayExpenses = useMemo(
    () =>
      expenses
        .filter((e) => isExpenseOn(e.occurredAt, now))
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    [expenses, now],
  )

  const over = summary.status === 'over'

  const reduceMotion = useReducedMotion()
  const container: Variants = {
    hidden: {},
    show: { transition: { staggerChildren: reduceMotion ? 0 : 0.06 } },
  }
  const item: Variants = reduceMotion
    ? { hidden: { opacity: 0 }, show: { opacity: 1, transition: { duration: 0.2 } } }
    : {
        hidden: { opacity: 0, y: 12 },
        show: {
          opacity: 1,
          y: 0,
          transition: { type: 'spring', bounce: 0, duration: 0.4, staggerChildren: 0.05 },
        },
      }

  return (
    <motion.div className="space-y-5" variants={container} initial="hidden" animate="show">
      <motion.header variants={item} className="flex items-center justify-between">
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
      </motion.header>

      {/* Budget hero — today's spending against the static daily limit; tap to edit budget */}
      <motion.section
        variants={item}
        role="button"
        tabIndex={0}
        onClick={() => setBudgetOpen(true)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setBudgetOpen(true)
          }
        }}
        aria-label="Today's spending — tap to edit budget"
        className={cn(
          'w-full cursor-pointer rounded-card p-5 text-left text-white shadow-soft transition-transform active:scale-[0.99]',
          over
            ? 'bg-gradient-to-br from-rose-600 to-red-700'
            : 'bg-gradient-to-br from-teal-600 to-emerald-700',
        )}
      >
        <p className="text-[13px] font-medium text-white/80">
          {over ? "You've exceeded your monthly budget by" : 'Spent today'}
        </p>
        <p className="tnum mt-1 text-[40px] leading-none font-bold tracking-[-0.03em]">
          {over ? formatMoney(summary.overspent, currency) : formatMoney(summary.spentToday, currency)}
          {!over && (
            <span className="text-[17px] font-semibold tracking-[-0.01em] text-white/70">
              {' '}
              / {formatMoney(summary.dailyLimit, currency)}
            </span>
          )}
        </p>
        <p className="mt-2 text-[13px] text-white/80">
          {over
            ? 'Try a few no-spend days to recover.'
            : `${formatMoney(summary.remainingBudget, currency)} left · ${summary.remainingDays} ${summary.remainingDays === 1 ? 'day' : 'days'} to go`}
        </p>
        <div className="mt-4">
          <Progress
            value={summary.utilization}
            aria-label="Monthly budget used"
            className="bg-white/20"
            barClassName={cn('bg-white', summary.status === 'warning' && 'bg-amber-300')}
          />
          <div className="mt-1.5 flex justify-between text-[11px] font-medium tracking-[0.01em] text-white/70">
            <span>{Math.round(summary.utilization * 100)}% of budget used</span>
            <span className="tnum">
              {formatMoney(summary.spentMonth, currency)} / {formatMoney(summary.budget, currency)}
            </span>
          </div>
        </div>
      </motion.section>

      <motion.section variants={item} aria-label="Month overview" className="grid grid-cols-2 gap-3">
        <motion.div variants={item}>
          <StatCard icon={Wallet} label="Monthly budget" value={formatMoney(summary.budget, currency)} />
        </motion.div>
        <motion.div variants={item}>
          <StatCard
            icon={PiggyBank}
            label="Savings"
            value={formatMoney(summary.savings, currency)}
            tone={summary.savings >= 0 ? 'positive' : 'negative'}
          />
        </motion.div>
        <motion.div variants={item}>
          <StatCard
            icon={CalendarClock}
            label="Days remaining"
            value={String(summary.remainingDays)}
          />
        </motion.div>
        <motion.div variants={item}>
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
        </motion.div>
      </motion.section>

      <motion.section variants={item} aria-label="Today's expenses">
        <div className="mb-2.5 flex items-baseline justify-between">
          <h2 className="text-[17px] font-semibold tracking-[-0.01em]">Today</h2>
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
            <AnimatePresence initial={false}>
              {todayExpenses.map((e, i) => (
                <ExpenseCard key={e.id} expense={e} index={i} />
              ))}
            </AnimatePresence>
          </div>
        )}
      </motion.section>

      <BudgetSheet open={budgetOpen} onOpenChange={setBudgetOpen} />
    </motion.div>
  )
}
