/** Recharts bits shared by the analytics charts — kept out of the component
 * files so they stay fast-refresh friendly. */

export const TOOLTIP_STYLE = {
  borderRadius: 12,
  border: '1px solid var(--border)',
  background: 'var(--card)',
  color: 'var(--foreground)',
  fontSize: 12,
  padding: '8px 12px',
  boxShadow: 'none',
}

/** Small muted tick labels, shared by every axis. */
export const AXIS_TICK = { fontSize: 11, fill: 'var(--muted-foreground)' }

/** Faint horizontal hairlines only. */
export const GRID_PROPS = { vertical: false, stroke: 'var(--border)', strokeOpacity: 0.6 }

/** Brief entrance, off entirely under reduced motion. */
export const chartMotion = (reduceMotion: boolean | null) => ({
  isAnimationActive: !reduceMotion,
  animationDuration: 400,
})

/** Short axis labels ("9K", "1.2L") — full amounts stay in the tooltip. */
export const axisMoney = (major: number) =>
  new Intl.NumberFormat(undefined, { notation: 'compact' }).format(major)
