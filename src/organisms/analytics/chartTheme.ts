/** Recharts bits shared by the analytics charts — kept out of the component
 * files so they stay fast-refresh friendly. */

export const TOOLTIP_STYLE = {
  borderRadius: 12,
  border: '1px solid var(--border)',
  background: 'var(--card)',
  color: 'var(--foreground)',
  fontSize: 12,
}

/** Short axis labels ("9K", "1.2L") — full amounts stay in the tooltip. */
export const axisMoney = (major: number) =>
  new Intl.NumberFormat(undefined, { notation: 'compact' }).format(major)
