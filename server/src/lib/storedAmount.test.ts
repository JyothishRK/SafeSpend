import { describe, expect, it } from 'vitest'
import { exact, storedAmount, summed, totalOf } from './storedAmount.js'

describe('storedAmount', () => {
  it('splits a wire amount into its columns', () => {
    expect(storedAmount({ amount: 125, thousandths: 1255 })).toEqual({ amount: 125, mils: 5 })
    expect(storedAmount({ amount: 125 })).toEqual({ amount: 125, mils: 0 })
  })

  it('keeps the exact earlier value when an app version from before the third decimal sends amount alone unchanged', () => {
    const before = { amount: 125, mils: 5 }
    expect(storedAmount({ amount: 125 }, before)).toEqual({ amount: 125, mils: 5 })
  })

  it('takes the new value when amount itself changed, even without thousandths', () => {
    const before = { amount: 125, mils: 5 }
    expect(storedAmount({ amount: 130 }, before)).toEqual({ amount: 130, mils: 0 })
  })

  it('refuses a zero amount', () => {
    expect(() => storedAmount({ amount: 0 })).toThrow('Amount must be greater than 0')
  })
})

describe('exact / totalOf / summed', () => {
  it('reconstructs the full value from the two columns', () => {
    expect(exact({ amount: 125, mils: 5 })).toBe(125.5)
    expect(exact({ amount: 125, mils: 0 })).toBe(125)
  })

  it('sums a list of rows without floating-point drift', () => {
    const rows = Array.from({ length: 500 }, () => ({ amount: 12, mils: 3 }))
    expect(totalOf(rows)).toBe(6150)
  })

  it('sums what the database already totalled', () => {
    expect(summed({ amount: 1000n, mils: 5 })).toBe(1000.5)
    expect(summed({ amount: null, mils: null })).toBe(0)
  })
})
