import { format } from 'date-fns'
import { PiggyBank, Plus, Search } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion, type Variants } from 'motion/react'
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState } from '@/molecules/EmptyState'
import { MoneyTicker } from '@/molecules/MoneyTicker'
import { Button } from '@/atoms/button'
import { Card } from '@/atoms/card'
import { Progress } from '@/atoms/progress'
import { BudgetSheet } from '@/organisms/budget/BudgetSheet'
import { ExpenseCard } from '@/organisms/expenses/ExpenseCard'
import { floorToWholeUnit, getBudgetSummary } from '@/shared/lib/budget'
import { cn } from '@/shared/lib/cn'
import { isExpenseOn, monthKey } from '@/shared/lib/dates'
import { fitText } from '@/shared/lib/fitText'
import { formatMoney } from '@/shared/lib/money'
import { useNow } from '@/pages/dashboard/useNow'
import { displayName, useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { useUiStore } from '@/shared/stores/useUiStore'

function StatCell({
  label,
  value,
  tone,
}: {
  label: string
  value: string
  tone?: 'positive' | 'negative'
}) {
  return (
    <div className="@container min-w-0 px-5 py-4">
      <p className="eyebrow">{label}</p>
      <p
        style={fitText(value.length, 20)}
        className={cn(
          'tnum mt-2 leading-none font-semibold tracking-[-0.02em]',
          tone === 'positive' && 'text-primary',
          tone === 'negative' && 'text-destructive',
        )}
      >
        {value}
      </p>
    </div>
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

  const summary = useMemo(
    () => getBudgetSummary(expenses, budget, now, currency),
    [expenses, budget, now, currency],
  )
  const todayExpenses = useMemo(
    () =>
      expenses
        .filter((e) => isExpenseOn(e.occurredAt, now))
        .sort((a, b) => b.occurredAt.localeCompare(a.occurredAt)),
    [expenses, now],
  )

  const over = summary.status === 'over'
  // The adaptive figures are estimates — shown as whole units, floored so the
  // amount shown is never more than what is actually safe to spend.
  const safeToday = floorToWholeUnit(summary.safeToday)
  const safeLeft = floorToWholeUnit(summary.safeLeftToday)
  const dayUsed = summary.safeToday > 0 ? summary.spentToday / summary.safeToday : 1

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
    <motion.div className="space-y-8" variants={container} initial="hidden" animate="show">
      <motion.header variants={item} className="flex items-center justify-between">
        <div>
          <p className="eyebrow">{format(now, 'EEEE, d MMMM')}</p>
          <h1 className="mt-1 text-[28px] leading-tight font-semibold tracking-[-0.03em]">
            Hi, {name.split(' ')[0]}
          </h1>
        </div>
        <Link
          to="/search"
          aria-label="Search expenses"
          className="flex size-10 items-center justify-center rounded-full border border-border text-muted-foreground transition-colors hover:text-foreground"
        >
          <Search className="size-4.5" />
        </Link>
      </motion.header>

      {/* Budget hero — today's spending against the adaptive safe-to-spend allowance; tap to edit budget */}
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
        className="@container w-full cursor-pointer rounded-xl text-left outline-none transition-opacity focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-background active:opacity-70"
      >
        <p className="eyebrow">{over ? "You've exceeded your monthly budget by" : 'Spent today'}</p>
        <p className="mt-3 flex flex-wrap items-baseline gap-x-2 gap-y-1">
          <MoneyTicker
            amount={over ? summary.overspent : summary.spentToday}
            currency={currency}
            className={cn('num-display', over && 'text-destructive')}
            fit={56}
          />
          {!over && (
            <span className="tnum text-[17px] font-medium text-muted-foreground">
              / {formatMoney(safeToday, currency)}
            </span>
          )}
        </p>
        {!over && summary.budget > 0 && (
          <p
            className={cn(
              'tnum mt-2 text-[15px] font-medium',
              safeLeft > 0 ? 'text-primary' : 'text-warning',
            )}
          >
            {safeLeft > 0
              ? `${formatMoney(safeLeft, currency)} safe to spend today`
              : "Today's allowance is used up"}
          </p>
        )}
        {/* Over budget: the month. Otherwise: today's spend against today's allowance. */}
        <Progress
          value={over ? summary.utilization : dayUsed}
          aria-label={over ? 'Monthly budget used' : "Today's allowance used"}
          className="mt-6 h-1 bg-muted dark:bg-muted"
          barClassName={cn(
            !over && dayUsed > 0.8 && 'bg-warning',
            (over || dayUsed >= 1) && 'bg-destructive',
          )}
        />
        {over ? (
          <p className="mt-3 text-[13px] text-muted-foreground">
            Try a few no-spend days to recover.
          </p>
        ) : (
          <div className="mt-3 flex items-baseline justify-between text-[13px] font-medium">
            <span className="tnum text-primary">
              {formatMoney(summary.remainingBudget, currency)} left
            </span>
            <span className="tnum text-muted-foreground">
              {summary.remainingDays} {summary.remainingDays === 1 ? 'day' : 'days'} to go
            </span>
          </div>
        )}
        <div className="mt-1.5 flex justify-between text-[12px] text-muted-foreground">
          <span>{Math.round(summary.utilization * 100)}% of budget used</span>
          <span className="tnum">
            {formatMoney(summary.spentMonth, currency)} / {formatMoney(summary.budget, currency)}
          </span>
        </div>
      </motion.section>

      <motion.section variants={item} aria-label="Month overview">
        <Card className="grid grid-cols-2">
          <motion.div variants={item} className="border-r border-b border-border">
            <StatCell label="Monthly budget" value={formatMoney(summary.budget, currency)} />
          </motion.div>
          <motion.div variants={item} className="border-b border-border">
            <StatCell
              label="Savings"
              value={summary.hasHistory ? formatMoney(summary.savings, currency) : '—'}
              tone={summary.hasHistory ? (summary.savings >= 0 ? 'positive' : 'negative') : undefined}
            />
          </motion.div>
          <motion.div variants={item} className="border-r border-border">
            {/* Not over: days-to-go already sits in the hero, so this cell keeps the static pace visible */}
            {over ? (
              <StatCell label="Days remaining" value={String(summary.remainingDays)} />
            ) : (
              <StatCell label="Daily pace" value={formatMoney(summary.dailyLimit, currency)} />
            )}
          </motion.div>
          <motion.div variants={item}>
            {over ? (
              <StatCell
                label="Overspent"
                value={formatMoney(summary.overspent, currency)}
                tone="negative"
              />
            ) : (
              <StatCell
                label="On pace to save"
                value={
                  summary.hasHistory
                    ? formatMoney(Math.round(summary.projectedSavings / 100) * 100, currency)
                    : '—'
                }
              />
            )}
          </motion.div>
        </Card>
      </motion.section>

      <motion.section variants={item} aria-label="Today's expenses">
        <div className="flex items-baseline justify-between border-b border-border pb-3">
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
                : `${formatMoney(safeToday, currency)} is safe to spend today — log expenses as you go.`
            }
            action={
              <Button onClick={() => openExpenseSheet()}>
                <Plus /> Add your first expense
              </Button>
            }
          />
        ) : (
          <div>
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
