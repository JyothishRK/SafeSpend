import { describe, expect, it } from 'vitest'
import {
  amountProblem,
  currencySymbol,
  formatMoney,
  formatSignedMoney,
  MAX_MINOR,
  toMajorString,
  toMinor,
} from '@/shared/lib/money'

describe('formatMoney', () => {
  it('formats whole-rupee amounts without decimals (INR, Indian digit grouping)', () => {
    expect(formatMoney(1250000)).toBe('₹12,500')
  })

  it('formats amounts with paise using 2 decimal places', () => {
    expect(formatMoney(1250050)).toBe('₹12,500.50')
  })

  it('formats zero', () => {
    expect(formatMoney(0)).toBe('₹0')
  })

  it('formats negative whole amounts', () => {
    expect(formatMoney(-500)).toBe('-₹5')
  })

  it('formats negative amounts with paise', () => {
    expect(formatMoney(-1550)).toBe('-₹15.50')
  })

  it('formats a non-INR currency using the default locale', () => {
    expect(formatMoney(150000, 'USD')).toBe('$1,500')
  })

  it('switches to compact notation above the 1,00,000 major-unit threshold when requested', () => {
    expect(formatMoney(10000000, 'INR', true)).toBe('₹1L')
  })

  it('does not use compact notation below the threshold even when requested', () => {
    expect(formatMoney(999900, 'INR', true)).toBe('₹9,999')
  })

  it('ignores compact when not requested, even above the threshold', () => {
    expect(formatMoney(10000000, 'INR', false)).toBe('₹1,00,000')
  })
})

describe('formatSignedMoney', () => {
  it('prefixes positive amounts with a plus', () => {
    expect(formatSignedMoney(120000)).toBe('+₹1,200')
  })

  it('leaves the Intl minus sign on negative amounts', () => {
    expect(formatSignedMoney(-120000)).toBe('-₹1,200')
  })

  it('does not sign zero', () => {
    expect(formatSignedMoney(0)).toBe('₹0')
  })
})

describe('currencies without a smaller unit', () => {
  it('shows no decimals for yen', () => {
    expect(formatMoney(33_333, 'JPY')).toMatch(/^[¥￥]333$/)
  })
})

describe('currencySymbol', () => {
  it('returns the INR symbol by default', () => {
    expect(currencySymbol()).toBe('₹')
  })

  it('returns the USD symbol', () => {
    expect(currencySymbol('USD')).toBe('$')
  })

  it('returns the EUR symbol', () => {
    expect(currencySymbol('EUR')).toBe('€')
  })
})

describe('toMinor', () => {
  it('parses a decimal string into integer minor units', () => {
    expect(toMinor('125.50')).toBe(12550)
  })

  it('rounds correctly despite floating point imprecision', () => {
    expect(toMinor('19.99')).toBe(1999)
  })

  it('accepts a number input directly', () => {
    expect(toMinor(125.5)).toBe(12550)
  })

  it('handles negative decimal strings', () => {
    expect(toMinor('-50.25')).toBe(-5025)
  })

  it('handles an integer string with no decimal part', () => {
    expect(toMinor('0')).toBe(0)
  })

  it('returns 0 for unparseable input', () => {
    expect(toMinor('abc')).toBe(0)
    expect(toMinor('')).toBe(0)
  })
})

describe('toMajorString', () => {
  it('renders a fractional amount with 2 decimal places', () => {
    expect(toMajorString(12550)).toBe('125.50')
  })

  it('renders a whole amount with no decimal places', () => {
    expect(toMajorString(12500)).toBe('125')
  })

  it('renders zero as "0"', () => {
    expect(toMajorString(0)).toBe('0')
  })

  it('renders negative fractional amounts', () => {
    expect(toMajorString(-1550)).toBe('-15.50')
  })

  it('renders a single-paisa amount', () => {
    expect(toMajorString(1)).toBe('0.01')
  })
})

describe('toMinor / toMajorString round trip', () => {
  it('round-trips a typical decimal amount', () => {
    expect(toMajorString(toMinor('42.75'))).toBe('42.75')
  })
})

describe('amountProblem', () => {
  it('names the limit of what the server can hold', () => {
    expect(amountProblem(MAX_MINOR)).toBeNull()
    expect(amountProblem(toMinor('10000000001'))).toBe('Amount must be 10,000,000,000 or less')
    expect(amountProblem(toMinor('25000000'))).toBeNull() // a month in Vietnamese dong
    expect(amountProblem(0)).toBe('Amount must be greater than 0')
    expect(amountProblem(NaN)).toBe('Amount must be greater than 0')
  })
})

describe('third-decimal currencies (KWD, BHD, OMR, JOD, TND, LYD)', () => {
  it('parses a third decimal into a tenth of a minor unit', () => {
    expect(toMinor('1.255', 'KWD')).toBe(125.5)
    expect(toMinor('1.25', 'KWD')).toBe(125)
    expect(toMinor('1', 'KWD')).toBe(100)
  })

  it('formats with three decimals only when the amount needs them', () => {
    expect(formatMoney(125.5, 'KWD')).toBe('KWD\u00a01.255')
    expect(formatMoney(125, 'KWD')).toBe('KWD\u00a01.250')
    expect(formatMoney(100, 'KWD')).toBe('KWD\u00a01')
  })

  it('shows a third decimal in the edit field only for a currency that has one', () => {
    expect(toMajorString(125.5, 'KWD')).toBe('1.255')
    expect(toMajorString(125.5, 'USD')).toBe('1.25')
  })

  it('round-trips a three-decimal amount', () => {
    expect(toMajorString(toMinor('1.255', 'KWD'), 'KWD')).toBe('1.255')
  })

  it('does not apply a third decimal to a currency that has none', () => {
    expect(toMinor('1.255', 'USD')).toBe(125) // rounded to the nearest cent (floating-point: 1.255 is just under in binary)
  })
})
