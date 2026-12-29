import {
  CURRENCY_CODES,
  currencyForZone,
  isCurrency,
  type Currency,
} from '../../server/src/lib/currencies'

export { isCurrency }
export const CURRENCY_COUNT = CURRENCY_CODES.length

/** IANA name of the time zone this device is set to. */
export const deviceTimeZone = (): string | undefined => Intl.DateTimeFormat().resolvedOptions().timeZone || undefined

export const detectCurrency = (): Currency => currencyForZone(deviceTimeZone())

const COMMON: Currency[] = ['USD', 'EUR', 'GBP', 'INR', 'JPY', 'CAD', 'AUD', 'SGD', 'AED']

/** For the picker: the most used first, then every other one by name. */
export function currencyGroups() {
  const names = new Intl.DisplayNames('en', { type: 'currency' })
  const option = (code: Currency) => ({ code, name: names.of(code) ?? code })
  return {
    common: COMMON.map(option),
    others: CURRENCY_CODES.filter((c) => !COMMON.includes(c))
      .map(option)
      .sort((a, b) => a.name.localeCompare(b.name)),
  }
}

/** Currencies in which a month costs thousands or millions. Only the size matters, as a starting point to edit. */
const TYPICAL_BUDGET: [major: number, codes: string][] = [
  [10_000, 'BWP CNY CZK DKK DOP EGP ERN GTQ HKD HNL MAD MDL MKD MUR MVR MXN NAD NIO NOK PHP SEK SRD STN SZL LSL THB TRY TWD UAH UYU ZAR ZMW'],
  [15_000, 'INR'],
  [100_000, 'AFN ALL AMD BDT BTN CRC CVE DJF DZD ETB GMD HTG HUF ISK JMD JPY KES KGS KZT LKR LRD MRU MZN NPR PKR RSD RUB SCR VUV XPF YER'],
  [500_000, 'AOA ARS BIF CDF CLP COP GNF KMF KRW MGA MMK MNT MWK NGN RWF SDG SOS SSP SYP TZS UGX XAF XOF IQD'],
  [5_000_000, 'IDR IRR KHR LAK LBP PYG UZS VND'],
]

/** What "Skip for now" starts with, in minor units. */
export const defaultBudgetMinor = (currency: string) =>
  (TYPICAL_BUDGET.find(([, codes]) => codes.split(' ').includes(currency))?.[0] ?? 1_000) * 100
