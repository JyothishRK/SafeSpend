import { hasThreeDecimals } from './amount'

/** Format integer minor units as a currency string, e.g. 1250000 → "₹12,500". */
export function formatMoney(minor: number, currency = 'INR', compact = false): string {
  const major = minor / 100
  const locale = currency === 'INR' ? 'en-IN' : undefined
  // Yen and won have no smaller unit; the six dinar-like currencies have a third decimal.
  const { maximumFractionDigits } = new Intl.NumberFormat(locale, { style: 'currency', currency }).resolvedOptions()
  const digits = hasThreeDecimals(currency) ? 3 : (maximumFractionDigits ?? 2)
  // Rounded to the currency's own smallest unit, so a third-decimal currency with none set shows no decimals either.
  const hasFraction = !Number.isInteger(Math.round(major * 10 ** digits) / 10 ** digits)
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: hasFraction ? digits : 0,
    maximumFractionDigits: hasFraction ? digits : 0,
    ...(compact && major >= 100000 ? { notation: 'compact' as const } : {}),
  }).format(major)
}

/**
 * Like `formatMoney` but always carries a sign, for values where "up or down"
 * is the point (pace, net saved). Intl already prefixes negatives.
 */
export function formatSignedMoney(minor: number, currency = 'INR'): string {
  return `${minor > 0 ? '+' : ''}${formatMoney(minor, currency)}`
}

export function currencySymbol(currency = 'INR'): string {
  const parts = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
    style: 'currency',
    currency,
    currencyDisplay: 'narrowSymbol',
  }).formatToParts(0)
  return parts.find((p) => p.type === 'currency')?.value ?? currency
}

/**
 * Parse a user-entered decimal string ("125.50") into minor units (12550). A third decimal, where the
 * currency has one ("1.255" in KWD), is kept as a tenth of a minor unit (1255.0 → stored with a `mils` digit).
 */
export function toMinor(input: string | number, currency = 'INR'): number {
  const n = typeof input === 'number' ? input : parseFloat(input)
  if (Number.isNaN(n)) return 0
  return hasThreeDecimals(currency) ? Math.round(n * 1000) / 10 : Math.round(n * 100)
}

/** The most that one amount can be, in minor units: the same as the server's. */
export const MAX_MINOR = 1_000_000_000_000

/** Why an amount cannot be saved, or null when it can. */
export function amountProblem(minor: number): string | null {
  if (!(minor > 0)) return 'Amount must be greater than 0'
  return minor > MAX_MINOR ? `Amount must be ${(MAX_MINOR / 100).toLocaleString('en-US')} or less` : null
}

/** Minor units → decimal string for form inputs ("125.5", or "1.255" for a currency with a third decimal). */
export function toMajorString(minor: number, currency = 'INR'): string {
  const major = minor / 100
  if (Number.isInteger(major)) return String(major)
  return major.toFixed(hasThreeDecimals(currency) ? 3 : 2)
}

export { hasThreeDecimals } from './amount'
