import { useReducedMotion } from 'motion/react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { Card } from '@/atoms/card'
import {
  AXIS_TICK,
  axisMoney,
  chartMotion,
  GRID_PROPS,
  TOOLTIP_STYLE,
} from '@/organisms/analytics/chartTheme'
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
  const motionProps = chartMotion(useReducedMotion())
  const dssMajor = dailyLimit && dailyLimit > 0 ? dailyLimit / 100 : undefined

  return (
    <Card className={className}>
      <div className="flex items-baseline justify-between px-5 pt-5 pb-2">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">This week vs last week</h2>
        <div className="flex gap-3">
          <LegendDot className="bg-primary" label="This" />
          <LegendDot className="bg-chart-ghost" label="Last" />
        </div>
      </div>

      <div className="px-3 pb-4">
        <ResponsiveContainer width="100%" height={176}>
          <BarChart data={data} margin={{ top: 8, right: 4, left: 0, bottom: 0 }} barGap={2}>
            <CartesianGrid {...GRID_PROPS} />
            <XAxis
              dataKey="label"
              tickLine={false}
              axisLine={false}
              tick={AXIS_TICK}
            />
            <YAxis
              tickLine={false}
              axisLine={false}
              width={36}
              tickFormatter={axisMoney}
              tick={AXIS_TICK}
            />
            <Tooltip
              cursor={{ fill: 'var(--muted)', opacity: 0.6 }}
              contentStyle={TOOLTIP_STYLE}
              formatter={(v, name) => [formatMoney(Math.round((v as number) * 100), currency), name]}
            />
            {dssMajor !== undefined && (
              <ReferenceLine
                y={dssMajor}
                stroke="var(--muted-foreground)"
                strokeDasharray="3 4"
                strokeOpacity={0.7}
                strokeWidth={1}
              />
            )}
            <Bar
              dataKey="previous"
              name="Last week"
              fill="var(--chart-ghost)"
              radius={[4, 4, 0, 0]}
              maxBarSize={12}
              {...motionProps}
            />
            <Bar
              dataKey="current"
              name="This week"
              radius={[4, 4, 0, 0]}
              maxBarSize={12}
              {...motionProps}
            >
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
        <p className="tnum px-5 pb-5 text-[11px] leading-4 text-muted-foreground">
          Dashed line: even-pace daily budget (
          {formatMoney(Math.round(dssMajor * 100), currency)}/day)
        </p>
      )}
    </Card>
  )
}
