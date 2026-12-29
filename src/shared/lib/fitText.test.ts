import { describe, expect, it } from 'vitest'
import { fitText } from './fitText'

describe('fitText', () => {
  it('gives longer figures a smaller share of the width', () => {
    expect(fitText(5, 56).fontSize).toBe('min(56px, 34.0cqw)')
    expect(fitText(17, 56).fontSize).toBe('min(56px, 10.0cqw)')
  })
})
