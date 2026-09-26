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

/** Equal-width month stats — no horizontal scroll. */
export function StatsRow({ items, className }: StatsRowProps) {
  return (
    <div
      role="region"
      aria-label="Month stats"
      className={cn('grid grid-cols-3 gap-2', className)}
    >
      {items.map(({ label, value, icon: Icon, tone }) => (
        <Card key={label} className="min-w-0 p-3">
          <div className="flex items-center gap-1 text-muted-foreground">
            {Icon && <Icon className="size-3 shrink-0" />}
            <span className="truncate text-[10px] font-medium tracking-wide uppercase">{label}</span>
          </div>
          <p
            className={cn(
              'tnum mt-1.5 truncate text-[15px] font-bold tracking-[-0.01em]',
              tone === 'positive' && 'text-primary',
              tone === 'negative' && 'text-destructive',
            )}
            title={value}
          >
            {value}
          </p>
        </Card>
      ))}
    </div>
  )
}
