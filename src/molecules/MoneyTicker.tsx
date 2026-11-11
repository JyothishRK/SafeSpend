import { animate, useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { formatMoney } from '@/shared/lib/money'

interface MoneyTickerProps {
  /** minor units, same as everywhere else */
  amount: number
  currency: string
  className?: string
}

/** Money that counts to its new value instead of snapping. Static on first paint. */
export function MoneyTicker({ amount, currency, className }: MoneyTickerProps) {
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

  return (
    <span ref={ref} className={className}>
      {formatMoney(amount, currency)}
    </span>
  )
}
