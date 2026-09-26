/** Format integer minor units as a currency string, e.g. 1250000 → "₹12,500". */
export function formatMoney(minor: number, currency = 'INR', compact = false): string {
  const major = minor / 100
  const hasPaise = Math.round(minor) % 100 !== 0
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : undefined, {
    style: 'currency',
    currency,
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: hasPaise ? 2 : 0,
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
  return (0)
    .toLocaleString(currency === 'INR' ? 'en-IN' : undefined, {
      style: 'currency',
      currency,
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })
    .replace(/[\d\s,]/g, '')
}

/** Parse a user-entered decimal string ("125.50") into minor units (12550). */
export function toMinor(input: string | number): number {
  const n = typeof input === 'number' ? input : parseFloat(input)
  if (Number.isNaN(n)) return 0
  return Math.round(n * 100)
}

/** Minor units → decimal string for form inputs ("125.5"). */
export function toMajorString(minor: number): string {
  const major = minor / 100
  return Number.isInteger(major) ? String(major) : major.toFixed(2)
}
