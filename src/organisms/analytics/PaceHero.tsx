import { TrendingDown, TrendingUp } from 'lucide-react'
import { Card } from '@/atoms/card'
import { cn } from '@/shared/lib/cn'
import { formatMoney, formatSignedMoney } from '@/shared/lib/money'

interface PaceHeroProps {
  /**
   * Signed net pace in minor units — positive means the days so far came in
   * under the daily limit. Undefined when the month has no budget to pace against.
   */
  savings?: number
  /** Headline fallback for a month with no budget. */
  spentMonth: number
  currency: string
  /** "Saturday, 26 September" for the live month, "August 2026" for a past one. */
  dateLabel: string
  /** Signed percent change in spend vs the same stretch of the previous month. */
  spendChangePct?: number
  className?: string
}

/**
 * The one number that answers "am I ahead this month?". Derived from the same
 * daily-limit math as Today, but reporting accumulated pace rather than today's
 * spend — the two heroes must not say the same thing.
 */
export function PaceHero({
  savings,
  spentMonth,
  currency,
  dateLabel,
  spendChangePct,
  className,
}: PaceHeroProps) {
  const hasPace = savings !== undefined
  const behind = hasPace && savings < 0
  const spendingMore = (spendChangePct ?? 0) > 0

  return (
    <Card className={cn('rounded-[2rem] p-6', className)}>
      <p className="text-[12px] font-medium tracking-wide text-muted-foreground uppercase">
        {hasPace ? (behind ? 'Behind pace' : 'Ahead of pace') : 'Spent this month'}
      </p>

      <div className="mt-2 flex flex-wrap items-end gap-x-3 gap-y-1.5">
        <p
          className={cn(
            'tnum text-[40px] leading-none font-bold tracking-[-0.03em]',
            behind && 'text-destructive',
          )}
        >
          {hasPace ? formatSignedMoney(savings, currency) : formatMoney(spentMonth, currency)}
        </p>
        {spendChangePct !== undefined && (
          <span
            className={cn(
              'mb-0.5 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[12px] font-semibold',
              spendingMore ? 'bg-destructive/10 text-destructive' : 'bg-primary/10 text-primary',
            )}
          >
            {spendingMore ? (
              <TrendingUp className="size-3.5" />
            ) : (
              <TrendingDown className="size-3.5" />
            )}
            {Math.abs(Math.round(spendChangePct))}%
          </span>
        )}
      </div>

      <p className="mt-2.5 text-[13px] text-muted-foreground">
        {dateLabel}
        {spendChangePct !== undefined &&
          ` · spending ${spendingMore ? 'up' : 'down'} vs last month to the same day`}
      </p>

      {!hasPace && (
        <p className="mt-1 text-[13px] text-muted-foreground">
          Set a budget for this month to track your pace.
        </p>
      )}
    </Card>
  )
}
