import { useId, type KeyboardEvent } from 'react'
import { motion, useReducedMotion } from 'motion/react'
import { cn } from '@/shared/lib/cn'
import { SPRING_SNAPPY } from '@/shared/lib/motion'

interface SegmentedProps<T extends string> {
  options: { value: T; label: string }[]
  value: T
  onChange: (value: T) => void
  className?: string
  'aria-label'?: string
}

/** iOS-style segmented control. */
export function Segmented<T extends string>({ options, value, onChange, className, ...aria }: SegmentedProps<T>) {
  const pillId = useId()
  const reduceMotion = useReducedMotion()

  function handleKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    const delta = e.key === 'ArrowRight' ? 1 : -1
    onChange(options[(index + delta + options.length) % options.length]!.value)
  }

  return (
    <div role="radiogroup" {...aria} className={cn('flex gap-1 rounded-full bg-muted p-1', className)}>
      {options.map((opt, i) => {
        const active = value === opt.value
        return (
          <motion.button
            key={opt.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(opt.value)}
            onKeyDown={(e) => handleKeyDown(e, i)}
            whileTap={reduceMotion ? undefined : { scale: 0.96 }}
            className="relative h-9 flex-1 rounded-full text-[13px] font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {active && (
              <motion.div
                layoutId={reduceMotion ? undefined : `segmented-pill-${pillId}`}
                className="glass-chip absolute inset-0 rounded-full"
                transition={reduceMotion ? { duration: 0.15 } : SPRING_SNAPPY}
              />
            )}
            <span
              className={cn(
                'relative z-10 tracking-[0.01em] transition-colors',
                active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {opt.label}
            </span>
          </motion.button>
        )
      })}
    </div>
  )
}
