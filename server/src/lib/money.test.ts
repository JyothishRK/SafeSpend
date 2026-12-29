import { describe, expect, it } from 'vitest'
import { formatMoney } from './money.js'

describe('formatMoney', () => {
  it('uses the currency of the account', () => {
    expect(formatMoney(10_000_000, 'INR')).toBe('₹1,00,000')
    expect(formatMoney(10_000_000, 'USD')).toBe('$100,000')
    expect(formatMoney(3333, 'USD')).toBe('$33.33')
    expect(formatMoney(33_333, 'JPY')).toBe('¥333')
  })
})
