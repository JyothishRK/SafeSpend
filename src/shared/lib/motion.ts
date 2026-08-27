/** Shared motion/react spring presets. Keep values in sync with the feel they were tuned for. */

/** Crisp, no-overshoot spring. Used for active-state pills/indicators. */
export const SPRING_SNAPPY = { type: 'spring', bounce: 0, duration: 0.35 } as const

/** Springy toggle motion with a touch of overshoot. Used for the switch thumb. */
export const SPRING_BOUNCY = { type: 'spring', bounce: 0.2, duration: 0.35 } as const

/** Fast, elastic pop. Used for the FAB press/hover feedback. */
export const SPRING_FAB = { type: 'spring', bounce: 0.25, duration: 0.3 } as const
