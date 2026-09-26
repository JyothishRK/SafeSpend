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
import {
  ChartPie,
  ChevronDown,
  PiggyBank,
  Receipt,
  TrendingDown,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  Bar,
  BarChart,
  Cell,
  Line,
  LineChart,
  Pie,
  PieChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { CategoryIcon } from '@/molecules/CategoryIcon'
import { EmptyState } from '@/molecules/EmptyState'
import { PageHeader } from '@/molecules/PageHeader'
import { Card } from '@/atoms/card'
import { Progress } from '@/atoms/progress'
import { Segmented } from '@/atoms/segmented'
import { CategoriesCard } from '@/organisms/analytics/CategoriesCard'
import { axisMoney, TOOLTIP_STYLE } from '@/organisms/analytics/chartTheme'
import { HistoryCard } from '@/organisms/analytics/HistoryCard'
import { PaceHero } from '@/organisms/analytics/PaceHero'
import { StatsRow, type StatItem } from '@/organisms/analytics/StatsRow'
import { WeekCompareChart } from '@/organisms/analytics/WeekCompareChart'
import { CATEGORY_COLORS } from '@/constants/colors'
import { getBudgetSummary } from '@/shared/lib/budget'
import { cn } from '@/shared/lib/cn'
import { localDayKey, localMonthKey, monthKey, monthLabel } from '@/shared/lib/dates'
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
  const [detailOpen, setDetailOpen] = useState(false)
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

    // Daily bars for the reference month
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

    // Weekly totals within the month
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

    // 6-month trend
    const trend = Array.from({ length: 6 }, (_, idx) => {
      const m = subMonths(now, 5 - idx)
      const key = monthKey(m)
      const total = expenses
        .filter((e) => localMonthKey(e.occurredAt) === key)
        .reduce((s, e) => s + e.amount, 0)
      return { month: format(m, 'MMM'), amount: total / 100 }
    })

    // Category breakdown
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

    const elapsedDays = range === 'this' ? now.getDate() : getDaysInMonth(refDate)
    const avgDaily = elapsedDays > 0 ? Math.round(spent / elapsedDays) : 0

    return { txCount: monthExpenses.length, daily, weeks, trend, catData, avgDaily }
  }, [expenses, categories, refMonth, refDate, range, now])

  const dssMajor = hasBudget ? summary.dailyLimit / 100 : undefined
  const overPace = hasBudget && summary.projectedSpend > summary.budget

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

      <PaceHero
        savings={paceSavings}
        spentMonth={summary.spentMonth}
        currency={currency}
        dateLabel={range === 'this' ? format(now, 'EEEE, d MMMM') : monthLabel(refMonth)}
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

      <section aria-label="More detail">
        <button
          type="button"
          onClick={() => setDetailOpen((o) => !o)}
          aria-expanded={detailOpen}
          className="flex w-full items-center justify-between rounded-2xl px-1 py-2 text-[14px] font-semibold outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          More detail
          <ChevronDown
            className={cn('size-4.5 text-muted-foreground transition-transform', detailOpen && 'rotate-180')}
          />
        </button>

        {detailOpen && (
          <div className="mt-1 space-y-4">
            {/* Projection — only meaningful for the current month */}
            {range === 'this' && hasBudget && (
              <Card
                className={cn(
                  'flex items-center gap-3.5 p-4',
                  overPace ? 'border-destructive/40' : 'border-primary/40',
                )}
              >
                <span
                  className={cn(
                    'flex size-11 shrink-0 items-center justify-center rounded-xl',
                    overPace ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary',
                  )}
                >
                  {overPace ? <TrendingUp className="size-5" /> : <TrendingDown className="size-5" />}
                </span>
                <div>
                  <p className="text-[14px] font-semibold">
                    Projected to spend {formatMoney(summary.projectedSpend, currency)} this month
                  </p>
                  <p className="text-[12px] text-muted-foreground">
                    {overPace
                      ? `${formatMoney(summary.projectedSpend - summary.budget, currency)} over budget at the current pace — keep days under ${formatMoney(summary.dailyLimit, currency)} to recover.`
                      : `On pace to finish ${formatMoney(summary.budget - summary.projectedSpend, currency)} under budget. Keep it up!`}
                  </p>
                </div>
              </Card>
            )}

            <div className="grid grid-cols-2 gap-3">
              <Card className="p-4">
                <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  Average daily spend
                </p>
                <p className="tnum mt-1.5 text-[19px] font-bold tracking-[-0.01em]">
                  {formatMoney(data.avgDaily, currency)}
                </p>
              </Card>
              <Card className="p-4">
                <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
                  Budget used
                </p>
                <p className="tnum mt-1.5 text-[19px] font-bold tracking-[-0.01em]">
                  {hasBudget ? `${Math.round(summary.utilization * 100)}%` : '—'}
                </p>
                {hasBudget && (
                  <Progress
                    value={summary.utilization}
                    className="mt-2"
                    aria-label="Budget utilization"
                  />
                )}
              </Card>
            </div>

            <ChartCard title="Daily spending">
              <ResponsiveContainer width="100%" height={160}>
                <BarChart data={data.daily} margin={{ top: 4, right: 0, left: 0, bottom: 0 }}>
                  <XAxis
                    dataKey="day"
                    tickLine={false}
                    axisLine={false}
                    interval={4}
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
                    labelFormatter={(l) => `Day ${l}`}
                  />
                  {dssMajor !== undefined && (
                    <ReferenceLine
                      y={dssMajor}
                      stroke="var(--muted-foreground)"
                      strokeDasharray="4 4"
                      strokeWidth={1}
                    />
                  )}
                  <Bar
                    dataKey="amount"
                    fill="var(--primary)"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={10}
                  />
                </BarChart>
              </ResponsiveContainer>
              {dssMajor !== undefined && (
                <p className="mt-1 text-[11px] tracking-[0.01em] text-muted-foreground">
                  Dashed line: even-pace daily budget (
                  {formatMoney(summary.dailyLimit, currency)}/day)
                </p>
              )}
            </ChartCard>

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
                  <Bar
                    dataKey="amount"
                    fill="var(--primary)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={36}
                  />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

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

            {data.catData.length > 0 && (
              <ChartCard title="By category">
                <div className="flex items-center gap-2">
                  <div className="w-[45%] shrink-0">
                    <ResponsiveContainer width="100%" height={150}>
                      <PieChart>
                        <Pie
                          data={data.catData.map((c) => ({
                            name: c.category?.name ?? 'Others',
                            value: c.total / 100,
                          }))}
                          dataKey="value"
                          innerRadius={38}
                          outerRadius={62}
                          paddingAngle={3}
                          strokeWidth={0}
                          onClick={(_, i) => goToCategory(data.catData[i]?.category?.id)}
                          cursor="pointer"
                        >
                          {data.catData.map((c, i) => (
                            <Cell key={i} fill={CATEGORY_COLORS[c.category?.color ?? 'slate'].hex} />
                          ))}
                        </Pie>
                        <Tooltip
                          contentStyle={TOOLTIP_STYLE}
                          formatter={(v, name) => [
                            formatMoney(Math.round((v as number) * 100), currency),
                            name,
                          ]}
                        />
                      </PieChart>
                    </ResponsiveContainer>
                  </div>
                  <div className="min-w-0 flex-1 space-y-2.5">
                    {data.catData.slice(0, 5).map((c) => (
                      <button
                        type="button"
                        key={c.category?.id ?? 'others'}
                        onClick={() => goToCategory(c.category?.id)}
                        disabled={!c.category?.id}
                        className="flex w-full items-center gap-2 rounded-lg text-left disabled:cursor-default"
                      >
                        <CategoryIcon category={c.category} size="sm" />
                        <div className="min-w-0 flex-1">
                          <div className="flex justify-between text-[12px]">
                            <span className="truncate font-medium">
                              {c.category?.name ?? 'Others'}
                            </span>
                            <span className="tnum ml-2 shrink-0 text-muted-foreground">
                              {Math.round(c.share * 100)}%
                            </span>
                          </div>
                          <Progress
                            value={c.share}
                            className="mt-1 h-1.5"
                            barClassName={CATEGORY_COLORS[c.category?.color ?? 'slate'].dot}
                          />
                        </div>
                      </button>
                    ))}
                    {data.catData.length > 5 && (
                      <p className="text-[11px] text-muted-foreground">
                        +{data.catData.length - 5} more (
                        {Math.round(data.catData.slice(5).reduce((s, c) => s + c.share, 0) * 100)}%)
                      </p>
                    )}
                  </div>
                </div>
              </ChartCard>
            )}
          </div>
        )}
      </section>
    </div>
  )
}
