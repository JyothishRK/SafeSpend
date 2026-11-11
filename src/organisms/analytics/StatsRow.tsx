import type { LucideIcon } from 'lucide-react'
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

/** Equal-width month stats — no horizontal scroll. */
export function StatsRow({ items, className }: StatsRowProps) {
  return (
    <div
      role="region"
      aria-label="Month stats"
      className={cn('grid grid-cols-3 divide-x divide-border border-y border-border', className)}
    >
      {items.map(({ label, value, icon: Icon, tone }) => (
        <div key={label} className="min-w-0 px-3 py-3 first:pl-1 last:pr-1">
          <div className="flex items-center gap-1 text-muted-foreground">
            {Icon && <Icon aria-hidden className="size-3 shrink-0" />}
            <span className="eyebrow truncate">{label}</span>
          </div>
          <p
            className={cn(
              'tnum mt-1.5 truncate text-[17px] leading-6 font-semibold tracking-[-0.01em]',
              tone === 'negative' && 'text-destructive',
            )}
            title={value}
          >
            {value}
          </p>
        </div>
      ))}
    </div>
  )
}
