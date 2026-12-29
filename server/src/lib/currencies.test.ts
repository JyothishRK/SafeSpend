import { describe, expect, it } from 'vitest'
import { CURRENCY_CODES, currencyForZone, isCurrency } from './currencies.js'

describe('currencies', () => {
  it('finds the currency of a place by its time zone, by old names too', () => {
    const places = {
      'Asia/Kolkata': 'INR', 'Asia/Calcutta': 'INR', 'America/New_York': 'USD', 'US/Pacific': 'USD', 'Europe/London': 'GBP',
      'Europe/Berlin': 'EUR', 'Europe/Sofia': 'EUR', 'Europe/Zurich': 'CHF', 'Europe/Stockholm': 'SEK', 'Europe/Kiev': 'UAH',
      'Asia/Tokyo': 'JPY', 'Australia/Sydney': 'AUD', 'America/Toronto': 'CAD', 'America/Buenos_Aires': 'ARS',
    }
    for (const [zone, code] of Object.entries(places)) expect(currencyForZone(zone), zone).toBe(code)
  })

  it('falls back to dollars where there is no telling', () => {
    for (const zone of ['UTC', 'Etc/GMT+5', '', 'constructor', undefined]) expect(currencyForZone(zone)).toBe('USD')
  })

  it('knows every inhabited time zone that the runtime does', () => {
    const unknown = Intl.supportedValuesOf('timeZone').filter(
      (zone) => currencyForZone(zone) === 'USD' && !/^(America|Pacific|US|Etc|Antarctica|Indian\/Chagos|Asia\/Dili|Africa\/Harare|UTC)/.test(zone),
    )
    expect(unknown).toEqual([])
  })

  it('lists only codes that can be formatted, and no others pass', () => {
    expect(CURRENCY_CODES.length).toBeGreaterThan(140)
    for (const code of CURRENCY_CODES) expect(() => new Intl.NumberFormat('en', { style: 'currency', currency: code })).not.toThrow()
    for (const bad of ['usd', 'XXX', 'toString', '', undefined]) expect(isCurrency(bad)).toBe(false)
  })
})
