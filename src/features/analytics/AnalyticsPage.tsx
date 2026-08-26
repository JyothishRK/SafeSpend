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
import { ChartPie, TrendingDown, TrendingUp } from 'lucide-react'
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
import { CategoryIcon } from '@/components/shared/CategoryIcon'
import { EmptyState } from '@/components/shared/EmptyState'
import { PageHeader } from '@/components/shared/PageHeader'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { Segmented } from '@/components/ui/segmented'
import { CATEGORY_COLORS } from '@/constants/colors'
import { getBudgetSummary } from '@/lib/budget'
import { cn } from '@/lib/cn'
import { localDayKey, localMonthKey, monthKey } from '@/lib/dates'
import { formatMoney } from '@/lib/money'
import { useDataStore } from '@/stores/useDataStore'
import { useSettingsStore } from '@/stores/useSettingsStore'

type Range = 'this' | 'last'

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card className="p-4">
      <h2 className="mb-3 text-[14px] font-semibold">{title}</h2>
      {children}
    </Card>
  )
}

const tooltipStyle = {
  borderRadius: 12,
  border: '1px solid var(--border)',
  background: 'var(--card)',
  color: 'var(--foreground)',
  fontSize: 12,
}

/** Short axis labels ("9K", "1.2L") — full amounts stay in the tooltip. */
const axisMoney = (major: number) => new Intl.NumberFormat(undefined, { notation: 'compact' }).format(major)

export default function AnalyticsPage() {
  const [range, setRange] = useState<Range>('this')
  const expenses = useDataStore((s) => s.expenses)
  const budgets = useDataStore((s) => s.budgets)
  const categories = useDataStore((s) => s.categories)
  const currency = useSettingsStore((s) => s.currency)
  const navigate = useNavigate()

  // Stable for the component's lifetime — recomputing per render would blow
  // away the `data` useMemo below on every render, not just on real changes.
  const now = useMemo(() => new Date(), [])
  const goToCategory = (categoryId?: string) => {
    if (categoryId) navigate(`/search?category=${categoryId}`)
  }
  const refDate = range === 'this' ? now : subMonths(now, 1)
  const refMonth = monthKey(refDate)
  const budget = budgets[refMonth]?.amount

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

    const elapsedDays =
      range === 'this' ? now.getDate() : getDaysInMonth(refDate)
    const avgDaily = elapsedDays > 0 ? Math.round(spent / elapsedDays) : 0

    return { monthExpenses, spent, daily, weeks, trend, catData, avgDaily }
  }, [expenses, categories, refMonth, refDate, range, now])

  const summary = getBudgetSummary(expenses, budgets[monthKey(now)]?.amount, now)
  const dssMajor = budget ? budget / 100 / getDaysInMonth(refDate) : undefined
  const overPace = budget !== undefined && summary.projectedSpend > (budget ?? 0)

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
      <PageHeader title="Analytics" subtitle="Trends, categories and projections" />

      <Segmented
        aria-label="Month"
        options={[
          { value: 'this', label: 'This month' },
          { value: 'last', label: 'Last month' },
        ]}
        value={range}
        onChange={setRange}
      />

      {/* Projection — only meaningful for the current month */}
      {range === 'this' && budget !== undefined && (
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
          <p className="tnum mt-1.5 text-[19px] font-bold tracking-[-0.01em]">{formatMoney(data.avgDaily, currency)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            Budget used
          </p>
          <p className="tnum mt-1.5 text-[19px] font-bold tracking-[-0.01em]">
            {budget ? `${Math.round((data.spent / budget) * 100)}%` : '—'}
          </p>
          {budget !== undefined && (
            <Progress value={data.spent / budget} className="mt-2" aria-label="Budget utilization" />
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
              contentStyle={tooltipStyle}
              formatter={(v) => [formatMoney(Math.round((v as number) * 100), currency), 'Spent']}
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
            <Bar dataKey="amount" fill="var(--primary)" radius={[4, 4, 0, 0]} maxBarSize={10} />
          </BarChart>
        </ResponsiveContainer>
        {dssMajor !== undefined && (
          <p className="mt-1 text-[11px] tracking-[0.01em] text-muted-foreground">
            Dashed line: even-pace daily budget ({formatMoney(Math.round(dssMajor * 100), currency)}/day)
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
              contentStyle={tooltipStyle}
              formatter={(v) => [formatMoney(Math.round((v as number) * 100), currency), 'Spent']}
            />
            <Bar dataKey="amount" fill="var(--primary)" radius={[6, 6, 0, 0]} maxBarSize={36} />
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
              contentStyle={tooltipStyle}
              formatter={(v) => [formatMoney(Math.round((v as number) * 100), currency), 'Spent']}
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
                    contentStyle={tooltipStyle}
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
                      <span className="truncate font-medium">{c.category?.name ?? 'Others'}</span>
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
  )
}
