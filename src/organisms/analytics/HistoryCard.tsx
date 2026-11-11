import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { cn } from '@/shared/lib/cn'

interface HistoryCardProps {
  /** Expenses logged in the reference month. */
  count: number
  /** Daily totals for the reference month, any unit — only the shape matters. */
  spark: number[]
  className?: string
}

/** Shortcut into the calendar, with the month's shape as a spark. */
export function HistoryCard({ count, spark, className }: HistoryCardProps) {
  const peak = Math.max(0, ...spark)

  return (
    <Link
      to="/calendar"
      className={cn(
        'flex items-center gap-4 rounded-lg border-b border-border px-1 py-3 outline-none transition-opacity active:opacity-70 focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <div className="shrink-0">
        <span className="eyebrow block">History</span>
        <p className="mt-1 flex items-baseline gap-1.5">
          <span className="tnum text-[17px] leading-6 font-semibold tracking-[-0.01em]">{count}</span>
          <span className="text-[13px] text-muted-foreground">
            {count === 1 ? 'expense' : 'expenses'}
          </span>
        </p>
      </div>
      {peak > 0 ? (
        <div aria-hidden className="flex h-8 min-w-0 flex-1 items-end gap-[2px]">
          {spark.map((v, i) => (
            <span
              key={i}
              className="flex-1 rounded-full bg-chart-ghost"
              style={{ height: `${Math.max(6, (v / peak) * 100)}%` }}
            />
          ))}
        </div>
      ) : (
        <span className="flex-1" />
      )}
      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  )
}
