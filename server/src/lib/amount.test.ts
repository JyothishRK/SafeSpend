import { describe, expect, it } from 'vitest'
import { fromMajor, fromWire, hasThreeDecimals, sumOf, tidy, toMajor, toWire } from './amount.js'

describe('hasThreeDecimals', () => {
  it('names the six currencies with a third decimal', () => {
    for (const c of ['BHD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND']) expect(hasThreeDecimals(c)).toBe(true)
    expect(hasThreeDecimals('USD')).toBe(false)
    expect(hasThreeDecimals('INR')).toBe(false)
  })
})

describe('tidy / sumOf', () => {
  it('clears floating-point drift from repeated tenths', () => {
    let total = 0
    for (let i = 0; i < 1000; i++) total += 125.3
    expect(Number.isInteger(total * 10)).toBe(false) // the drift this guards against
    expect(tidy(total)).toBe(125_300)
  })

  it('sums a list of fractional amounts exactly', () => {
    expect(sumOf([125.5, 33.7, 0.1])).toBe(159.3)
  })

  it('leaves a whole number untouched', () => {
    expect(tidy(12550)).toBe(12550)
  })
})

describe('fromMajor / toMajor', () => {
  it('keeps a third decimal for a currency that has one', () => {
    expect(fromMajor(1.255, 'KWD')).toBe(125.5)
    expect(toMajor(125.5)).toBe(1.255)
  })

  it('rounds to the nearest cent for a currency with two decimals', () => {
    expect(fromMajor(1.255, 'USD')).toBe(125) // 1.255 rounds down in binary floating point
    expect(fromMajor(1.265, 'USD')).toBe(126)
  })
})

describe('toWire / fromWire', () => {
  it('splits an amount into minor units and thousandths', () => {
    expect(toWire(125.5)).toEqual({ amount: 125, thousandths: 1255 })
    expect(toWire(125)).toEqual({ amount: 125, thousandths: 1250 })
  })

  it('prefers thousandths when it agrees with amount', () => {
    expect(fromWire({ amount: 125, thousandths: 1255 })).toBe(125.5)
  })

  it('falls back to amount alone when there is no thousandths, as an app version from before it sends', () => {
    expect(fromWire({ amount: 125 })).toBe(125)
  })

  it('falls back to amount when thousandths disagrees, such as a stale value echoed back after amount alone changed', () => {
    expect(fromWire({ amount: 99, thousandths: 1255 })).toBe(99)
  })
})
