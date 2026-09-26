import { ChevronRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Card } from '@/atoms/card'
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
        'block rounded-3xl outline-none transition-transform active:scale-[0.99] focus-visible:ring-2 focus-visible:ring-ring',
        className,
      )}
    >
      <Card className="flex h-full flex-col p-4">
        <div className="flex items-center justify-between text-muted-foreground">
          <span className="text-[11px] font-medium tracking-wide uppercase">History</span>
          <ChevronRight className="size-4" />
        </div>
        <p className="tnum mt-1.5 text-[19px] font-bold tracking-[-0.01em]">{count}</p>
        <p className="text-[12px] text-muted-foreground">
          {count === 1 ? 'expense' : 'expenses'}
        </p>
        {peak > 0 && (
          <div aria-hidden className="mt-auto flex h-8 items-end gap-[2px] pt-3">
            {spark.map((v, i) => (
              <span
                key={i}
                className="flex-1 rounded-full bg-primary/30"
                style={{ height: `${Math.max(6, (v / peak) * 100)}%` }}
              />
            ))}
          </div>
        )}
      </Card>
    </Link>
  )
}
