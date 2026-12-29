import { TrendingDown, TrendingUp } from 'lucide-react'
import { MoneyTicker } from '@/molecules/MoneyTicker'
import { cn } from '@/shared/lib/cn'
import { fitText } from '@/shared/lib/fitText'
import { formatSignedMoney } from '@/shared/lib/money'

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
    <section className={cn('@container px-1 pt-2 pb-1', className)}>
      <p className="eyebrow">
        {hasPace ? (behind ? 'Behind pace' : 'Ahead of pace') : 'Spent this month'}
      </p>

      <div className="mt-3 flex flex-wrap items-end gap-x-3 gap-y-2">
        {hasPace ? (
          <p
            className={cn('num-display', behind && 'text-destructive')}
            style={fitText(formatSignedMoney(savings, currency).length, 52)}
          >
            {formatSignedMoney(savings, currency)}
          </p>
        ) : (
          <p className="num-display">
            <MoneyTicker amount={spentMonth} currency={currency} fit={52} />
          </p>
        )}
        {spendChangePct !== undefined && (
          <span
            className={cn(
              'tnum mb-1.5 inline-flex items-center gap-1 rounded-full border border-border px-2 py-0.5 text-[12px] font-medium',
              spendingMore ? 'text-destructive' : 'text-primary',
            )}
          >
            {spendingMore ? (
              <TrendingUp aria-hidden className="size-3.5" />
            ) : (
              <TrendingDown aria-hidden className="size-3.5" />
            )}
            {Math.abs(Math.round(spendChangePct))}%
          </span>
        )}
      </div>

      <p className="mt-3 text-[13px] leading-5 text-muted-foreground">
        {dateLabel}
        {spendChangePct !== undefined &&
          ` · spending ${spendingMore ? 'up' : 'down'} vs last month to the same day`}
      </p>

      {!hasPace && (
        <p className="mt-1 text-[13px] leading-5 text-muted-foreground">
          Set a budget for this month to track your pace.
        </p>
      )}
    </section>
  )
}
