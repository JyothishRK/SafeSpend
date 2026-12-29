import type { CSSProperties } from 'react'

/** Shrinks a one-line figure of `length` characters to fit its nearest `@container`, up to `max` pixels. */
export const fitText = (length: number, max: number): CSSProperties => ({ fontSize: `min(${max}px, ${(170 / length).toFixed(1)}cqw)` })
