import { describe, expect, it } from 'vitest'
import { SPRING_BOUNCY, SPRING_FAB, SPRING_SNAPPY } from '@/shared/lib/motion'

describe('spring presets', () => {
  it('SPRING_SNAPPY is a crisp, no-overshoot spring', () => {
    expect(SPRING_SNAPPY).toEqual({ type: 'spring', bounce: 0, duration: 0.35 })
  })

  it('SPRING_BOUNCY has a touch of overshoot', () => {
    expect(SPRING_BOUNCY).toEqual({ type: 'spring', bounce: 0.2, duration: 0.35 })
  })

  it('SPRING_FAB is a fast, elastic pop', () => {
    expect(SPRING_FAB).toEqual({ type: 'spring', bounce: 0.25, duration: 0.3 })
  })

  it('all presets declare type "spring"', () => {
    for (const preset of [SPRING_SNAPPY, SPRING_BOUNCY, SPRING_FAB]) {
      expect(preset.type).toBe('spring')
    }
  })
})
