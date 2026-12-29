import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { fitText } from '@/shared/lib/fitText'
import { formatMoney } from '@/shared/lib/money'

interface MoneyTickerProps {
  /** minor units, same as everywhere else */
  amount: number
  currency: string
  className?: string
  /** Largest size in pixels; long amounts shrink to fit the nearest `@container`. */
  fit?: number
}

/** Money that counts to its new value instead of snapping. Static on first paint. */
export function MoneyTicker({ amount, currency, className, fit }: MoneyTickerProps) {
  const ref = useRef<HTMLSpanElement>(null)
  const prev = useRef(amount)
  const reduceMotion = useReducedMotion()

  useEffect(() => {
    const from = prev.current
    prev.current = amount
    if (reduceMotion || from === amount) return
    const controls = animate(from, amount, {
      type: 'spring',
      bounce: 0,
      duration: 0.6,
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = formatMoney(Math.round(v), currency)
      },
    })
    return () => controls.stop()
  }, [amount, currency, reduceMotion])

  const text = formatMoney(amount, currency)
  return (
    <span ref={ref} className={className} style={fit ? fitText(text.length, fit) : undefined}>
      {text}
    </span>
  )
}
