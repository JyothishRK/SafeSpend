import {
  Bar,
  BarChart,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card } from '@/atoms/card'
import { axisMoney, TOOLTIP_STYLE } from '@/organisms/analytics/chartTheme'
import { formatMoney } from '@/shared/lib/money'

/**
 * Structural mirror of `DayCompare` from the analytics page's `weekCompare`
 * lib — organisms sit below pages in the import tier, so the type is restated
 * here rather than imported.
 */
export type WeekCompareDatum = {
  key: string
  label: string
  current: number
  previous: number
  isToday: boolean
  isFuture: boolean
}

interface WeekCompareChartProps {
  /** Seven Monday-aligned days, amounts in major units. */
  data: WeekCompareDatum[]
  currency: string
  /** Even-pace daily budget in minor units, drawn as a dashed reference line. */
  dailyLimit?: number
  className?: string
}

function LegendDot({ className, label }: { className: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
      <span aria-hidden className={`size-2 rounded-full ${className}`} />
      {label}
    </span>
  )
}

export function WeekCompareChart({
  data,
  currency,
  dailyLimit,
  className,
}: WeekCompareChartProps) {
  const dssMajor = dailyLimit && dailyLimit > 0 ? dailyLimit / 100 : undefined

  return (
    <Card className={className}>
      <div className="flex items-baseline justify-between p-4 pb-1">
        <h2 className="text-[14px] font-semibold">This week vs last week</h2>
        <div className="flex gap-3">
          <LegendDot className="bg-primary" label="This" />
          <LegendDot className="bg-chart-ghost" label="Last" />
        </div>
      </div>

      <div className="px-2 pb-3">
        <ResponsiveContainer width="100%" height={176}>
          <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2}>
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
              formatter={(v, name) => [formatMoney(Math.round((v as number) * 100), currency), name]}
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
              dataKey="previous"
              name="Last week"
              fill="var(--chart-ghost)"
              radius={[5, 5, 0, 0]}
              maxBarSize={14}
            />
            <Bar dataKey="current" name="This week" radius={[5, 5, 0, 0]} maxBarSize={14}>
              {data.map((d) => (
                <Cell
                  key={d.key}
                  fill={d.isToday ? 'var(--chart-accent)' : 'var(--primary)'}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {dssMajor !== undefined && (
        <p className="px-4 pb-4 text-[11px] tracking-[0.01em] text-muted-foreground">
          Dashed line: even-pace daily budget (
          {formatMoney(Math.round(dssMajor * 100), currency)}/day)
        </p>
      )}
    </Card>
  )
}
