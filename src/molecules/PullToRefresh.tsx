import { ArrowDown, Loader2 } from 'lucide-react'
import { animate, motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react'
import { useRef, useState, type ReactNode, type TouchEvent } from 'react'
import { cn } from '@/shared/lib/cn'
import { SPRING_SNAPPY } from '@/shared/lib/motion'

/** Indicator travel (px, after resistance) that arms a refresh on release. */
const THRESHOLD = 64
const MAX_PULL = 96
/** Rubber band: the indicator moves half as far as the finger. */
const RESISTANCE = 0.5
/** Finger travel before the gesture is classified as a pull or left alone. */
const SLOP = 8
const SIZE = 36

interface PullToRefreshProps {
  onRefresh: () => Promise<unknown>
  disabled?: boolean
  className?: string
  children: ReactNode
}

/**
 * Pull down from the very top of the page to refresh. Touch only, and only
 * for a clearly vertical downward drag that starts at scrollY 0 with no
 * dialog open — scrolling, row swipes and sheets are left alone.
 */
export function PullToRefresh({ onRefresh, disabled, className, children }: PullToRefreshProps) {
  const reduceMotion = useReducedMotion()
  const pull = useMotionValue(0)
  const y = useTransform(pull, (p) => p - SIZE)
  const opacity = useTransform(pull, [0, THRESHOLD / 2, THRESHOLD], [0, 0.4, 1])
  const [armed, setArmed] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  // null = no gesture; 'pending' = not yet classified; 'pull' = ours
  const gesture = useRef<{
    x: number
    y: number
    state: 'pending' | 'pull'
    dist: number
  } | null>(null)

  const settle = (to: number) => {
    if (reduceMotion) pull.set(to)
    else animate(pull, to, SPRING_SNAPPY)
  }

  const onTouchStart = (e: TouchEvent) => {
    gesture.current = null
    if (disabled || refreshing || e.touches.length !== 1 || window.scrollY > 0) return
    // Portalled sheets still bubble React events up to here.
    if (document.querySelector('[role="dialog"]')) return
    gesture.current = {
      x: e.touches[0].clientX,
      y: e.touches[0].clientY,
      state: 'pending',
      dist: 0,
    }
  }

  const onTouchMove = (e: TouchEvent) => {
    const g = gesture.current
    if (!g) return
    const dx = e.touches[0].clientX - g.x
    const dy = e.touches[0].clientY - g.y
    if (g.state === 'pending') {
      if (Math.abs(dx) < SLOP && Math.abs(dy) < SLOP) return
      if (dy <= 0 || dy < Math.abs(dx) * 1.5 || window.scrollY > 0) {
        gesture.current = null
        return
      }
      g.state = 'pull'
    }
    g.dist = Math.min(MAX_PULL, Math.max(0, dy * RESISTANCE))
    setArmed(g.dist >= THRESHOLD)
    if (!reduceMotion) pull.set(g.dist)
  }

  const onTouchEnd = () => {
    const g = gesture.current
    gesture.current = null
    setArmed(false)
    if (g?.state !== 'pull') return
    if (g.dist < THRESHOLD) {
      settle(0)
      return
    }
    setRefreshing(true)
    settle(THRESHOLD)
    // A failed refresh still has to release the spinner.
    void Promise.resolve()
      .then(onRefresh)
      .catch(() => {})
      .finally(() => {
        setRefreshing(false)
        settle(0)
      })
  }

  return (
    <div
      className={cn('relative', className)}
      onTouchStart={onTouchStart}
      onTouchMove={onTouchMove}
      onTouchEnd={onTouchEnd}
      onTouchCancel={onTouchEnd}
    >
      <motion.div
        role="status"
        style={{ y, opacity }}
        className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center"
      >
        <span className="flex size-9 items-center justify-center rounded-full border border-border bg-muted text-muted-foreground">
          {refreshing ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <ArrowDown
              className={cn('size-4 transition-transform duration-200', armed && 'rotate-180')}
              aria-hidden="true"
            />
          )}
        </span>
        {refreshing && <span className="sr-only">Refreshing</span>}
      </motion.div>
      {children}
    </div>
  )
}
