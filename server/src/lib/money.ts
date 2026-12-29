/** Integer minor units as text, such as 1250000 → "₹12,500". Whole amounts have no decimals. */
export function formatMoney(minor: number, currency: string): string {
  return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-US', {
    style: 'currency',
    currency,
    ...((minor % 100 === 0 || currency === 'INR') && { minimumFractionDigits: 0, maximumFractionDigits: 0 }),
  }).format(minor / 100)
}
