import { cn } from '@/shared/lib/cn'

interface ProgressProps {
  /** 0..1 (values above 1 clamp full) */
  value: number
  className?: string
  barClassName?: string
  'aria-label'?: string
}

export function Progress({ value, className, barClassName, ...aria }: ProgressProps) {
  const pct = Math.min(100, Math.max(0, value * 100))
  return (
    <div
      role="progressbar"
      aria-valuenow={Math.round(pct)}
      aria-valuemin={0}
      aria-valuemax={100}
      {...aria}
      className={cn('h-2 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10', className)}
    >
      <div
        className={cn('h-full rounded-full bg-primary transition-all duration-500', barClassName)}
        style={{ width: `${pct}%` }}
      />
    </div>
  )
}
