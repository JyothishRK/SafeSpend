import type { LucideIcon } from 'lucide-react'
import { Card } from '@/atoms/card'
import { cn } from '@/shared/lib/cn'

export interface StatItem {
  label: string
  /** Pre-formatted — the caller owns currency and rounding. */
  value: string
  icon?: LucideIcon
  tone?: 'positive' | 'negative'
}

interface StatsRowProps {
  items: StatItem[]
  className?: string
}

/** Month stats as a swipeable rail, so a fourth stat never squeezes the others. */
export function StatsRow({ items, className }: StatsRowProps) {
  return (
    <div
      aria-label="Month stats"
      className={cn(
        'no-scrollbar -mx-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4',
        className,
      )}
    >
      {items.map(({ label, value, icon: Icon, tone }) => (
        <Card key={label} className="min-w-[8.5rem] shrink-0 snap-start p-4">
          <div className="flex items-center gap-1.5 text-muted-foreground">
            {Icon && <Icon className="size-3.5" />}
            <span className="text-[11px] font-medium tracking-wide uppercase">{label}</span>
          </div>
          <p
            className={cn(
              'tnum mt-1.5 text-[19px] font-bold tracking-[-0.01em]',
              tone === 'positive' && 'text-primary',
              tone === 'negative' && 'text-destructive',
            )}
          >
            {value}
          </p>
        </Card>
      ))}
    </div>
  )
}
