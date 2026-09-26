import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  getDaysInMonth,
  isAfter,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns'
import { ChartPie, PiggyBank, Receipt, TrendingUp, Wallet } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bar,
  BarChart,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { EmptyState } from '@/molecules/EmptyState'
import { PageHeader } from '@/molecules/PageHeader'
import { Card } from '@/atoms/card'
import { Segmented } from '@/atoms/segmented'
import { CategoriesCard } from '@/organisms/analytics/CategoriesCard'
import { axisMoney, TOOLTIP_STYLE } from '@/organisms/analytics/chartTheme'
import { HistoryCard } from '@/organisms/analytics/HistoryCard'
import { PaceHero } from '@/organisms/analytics/PaceHero'
import { StatsRow, type StatItem } from '@/organisms/analytics/StatsRow'
import { WeekCompareChart } from '@/organisms/analytics/WeekCompareChart'
import { getBudgetSummary } from '@/shared/lib/budget'
import { localDayKey, localMonthKey, monthKey } from '@/shared/lib/dates'
import { formatMoney, formatSignedMoney } from '@/shared/lib/money'
import { spendChangeVsPreviousMonth } from '@/pages/analytics/lib/monthCompare'
import { weekCompare } from '@/pages/analytics/lib/weekCompare'
import { useNow } from '@/pages/dashboard/useNow'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'

type Range = 'this' | 'last'

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="p-4">
      <h2 className="mb-3 text-[14px] font-semibold">{title}</h2>
      {children}
    </Card>
  )
}

export default function AnalyticsPage() {
  const [range, setRange] = useState<Range>('this')
  const expenses = useDataStore((s) => s.expenses)
  const budgets = useDataStore((s) => s.budgets)
  const categories = useDataStore((s) => s.categories)
  const currency = useSettingsStore((s) => s.currency)
  const navigate = useNavigate()

  const now = useNow()
  const goToCategory = (categoryId?: string) => {
    if (categoryId) navigate(`/search?category=${categoryId}`)
  }

  // `refNow` is the date the budget math paces against. For a finished month
  // that has to be its last day, or the projection reads as a partial month.
  const { refDate, refNow } = useMemo(() => {
    if (range === 'this') return { refDate: now, refNow: now }
    const last = subMonths(now, 1)
    return { refDate: last, refNow: endOfMonth(last) }
  }, [range, now])

  const refMonth = monthKey(refDate)
  const budget = budgets[refMonth]?.amount
  const summary = useMemo(
    () => getBudgetSummary(expenses, budget, refNow),
    [expenses, budget, refNow],
  )
  const hasBudget = summary.budget > 0

  // Pace for the live month accrues day by day; a completed month has no days
  // left to recover in, so its net is simply budget − spent.
  const paceSavings = !hasBudget
    ? undefined
    : range === 'this'
      ? summary.savings
      : summary.remainingBudget

  const week = useMemo(() => weekCompare(expenses, now), [expenses, now])

  // Compare like for like: the live month only has days up to today.
  const compareDay = range === 'this' ? now.getDate() : getDaysInMonth(refDate)
  const spendChangePct = useMemo(
    () => spendChangeVsPreviousMonth(expenses, refDate, compareDay),
    [expenses, refDate, compareDay],
  )

  const data = useMemo(() => {
    const monthExpenses = expenses.filter((e) => localMonthKey(e.occurredAt) === refMonth)
    const spent = monthExpenses.reduce((s, e) => s + e.amount, 0)

    const days = eachDayOfInterval({ start: startOfMonth(refDate), end: endOfMonth(refDate) })
    const byDay = new Map<string, number>()
    for (const e of monthExpenses) {
      const k = localDayKey(e.occurredAt)
      byDay.set(k, (byDay.get(k) ?? 0) + e.amount)
    }
    const daily = days.map((d) => ({
      day: d.getDate(),
      amount: (byDay.get(format(d, 'yyyy-MM-dd')) ?? 0) / 100,
      future: isAfter(d, now),
    }))

    // Weekly totals within the selected month (Mon-start)
    const weeks: { label: string; amount: number }[] = []
    let cursor = startOfWeek(startOfMonth(refDate), { weekStartsOn: 1 })
    let i = 1
    while (cursor <= endOfMonth(refDate)) {
      const end = endOfWeek(cursor, { weekStartsOn: 1 })
      const total = monthExpenses
        .filter((e) => {
          const d = new Date(e.occurredAt)
          return d >= cursor && d <= end
        })
        .reduce((s, e) => s + e.amount, 0)
      weeks.push({ label: `W${i}`, amount: total / 100 })
      cursor = new Date(end.getTime() + 1)
      i++
    }

    const trend = Array.from({ length: 6 }, (_, idx) => {
      const m = subMonths(now, 5 - idx)
      const key = monthKey(m)
      const total = expenses
        .filter((e) => localMonthKey(e.occurredAt) === key)
        .reduce((s, e) => s + e.amount, 0)
      return { month: format(m, 'MMM'), amount: total / 100 }
    })

    const byCategory = new Map<string, number>()
    for (const e of monthExpenses)
      byCategory.set(e.categoryId, (byCategory.get(e.categoryId) ?? 0) + e.amount)
    const catData = [...byCategory.entries()]
      .map(([id, total]) => ({
        category: categories.find((c) => c.id === id),
        total,
        share: spent > 0 ? total / spent : 0,
      }))
      .sort((a, b) => b.total - a.total)

    return { txCount: monthExpenses.length, daily, weeks, trend, catData }
  }, [expenses, categories, refMonth, refDate, now])

  const stats: StatItem[] = [
    {
      label: 'Net',
      value: paceSavings === undefined ? '—' : formatSignedMoney(paceSavings, currency),
      icon: PiggyBank,
      tone: paceSavings === undefined ? undefined : paceSavings >= 0 ? 'positive' : 'negative',
    },
    range === 'this'
      ? {
          label: 'Forecast',
          value: formatMoney(summary.projectedSpend, currency),
          icon: TrendingUp,
        }
      : {
          label: 'Budget',
          value: hasBudget ? formatMoney(summary.budget, currency) : '—',
          icon: Wallet,
        },
    { label: 'Expenses', value: formatMoney(summary.spentMonth, currency), icon: Receipt },
  ]

  if (expenses.length === 0) {
    return (
      <div className="space-y-5">
        <PageHeader title="Analytics" subtitle="Trends, categories and projections" />
        <EmptyState
          icon={ChartPie}
          title="No insights yet"
          description="Log a few expenses and this page fills up with charts, trends and a month-end projection."
        />
      </div>
    )
  }

  const weeklySpending = (
    <ChartCard title="Weekly spending">
      <ResponsiveContainer width="100%" height={140}>
        <BarChart data={data.weeks} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
          <XAxis
            dataKey="label"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={36}
            tickFormatter={axisMoney}
            tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
          />
          <Tooltip
            cursor={{ fill: 'var(--muted)' }}
            contentStyle={TOOLTIP_STYLE}
            formatter={(v) => [
              formatMoney(Math.round((v as number) * 100), currency),
              'Spent',
            ]}
          />
          <Bar dataKey="amount" fill="var(--primary)" radius={[6, 6, 0, 0]} maxBarSize={36} />
        </BarChart>
      </ResponsiveContainer>
    </ChartCard>
  )

  const sixMonthTrend = (
    <ChartCard title="6-month trend">
      <ResponsiveContainer width="100%" height={140}>
        <LineChart data={data.trend} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
          <XAxis
            dataKey="month"
            tickLine={false}
            axisLine={false}
            tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
          />
          <YAxis
            tickLine={false}
            axisLine={false}
            width={36}
            tickFormatter={axisMoney}
            tick={{ fontSize: 10, fill: 'var(--muted-foreground)' }}
          />
          <Tooltip
            contentStyle={TOOLTIP_STYLE}
            formatter={(v) => [
              formatMoney(Math.round((v as number) * 100), currency),
              'Spent',
            ]}
          />
          <Line
            type="monotone"
            dataKey="amount"
            stroke="var(--primary)"
            strokeWidth={2.5}
            dot={{ r: 3, fill: 'var(--primary)' }}
          />
        </LineChart>
      </ResponsiveContainer>
    </ChartCard>
  )

  return (
    <div className="space-y-4">
      <PageHeader title="Analytics" subtitle="Are you ahead or behind?" />

      <Segmented
        aria-label="Month"
        options={[
          { value: 'this', label: 'This month' },
          { value: 'last', label: 'Last month' },
        ]}
        value={range}
        onChange={setRange}
      />

      {range === 'this' ? (
        <>
          <PaceHero
            savings={paceSavings}
            spentMonth={summary.spentMonth}
            currency={currency}
            dateLabel={format(now, 'EEEE, d MMMM')}
            spendChangePct={spendChangePct}
          />
          <WeekCompareChart data={week} currency={currency} dailyLimit={summary.dailyLimit} />
          <StatsRow items={stats} />
          <div className="grid grid-cols-2 gap-3">
            <HistoryCard count={data.txCount} spark={data.daily.map((d) => d.amount)} />
            <CategoriesCard
              items={data.catData.slice(0, 3)}
              currency={currency}
              onSelect={goToCategory}
            />
          </div>
          {weeklySpending}
        </>
      ) : (
        <>
          <StatsRow items={stats} />
          {weeklySpending}
          {sixMonthTrend}
        </>
      )}
    </div>
  )
}
