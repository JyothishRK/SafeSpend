import { useEffect, useState } from 'react'

/**
 * "Now", refreshed each minute and on tab refocus — keeps Daily Safe Spend
 * correct across midnight/month boundaries while the app stays open.
 */
export function useNow(): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const tick = () => setNow(new Date())
    const interval = setInterval(tick, 60_000)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [])
  return now
}
