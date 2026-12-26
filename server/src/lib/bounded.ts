import { z } from 'zod'

/**
 * An array whose length is checked before its items. zod 3 checks every item even when `.max()` already
 * failed and reports a problem for each, so a small request could use up all memory.
 */
export function boundedArray<T extends z.ZodTypeAny>(item: T, max: number, message = `At most ${max} items`) {
  return z.array(z.unknown()).max(max, message).pipe(z.array(item))
}

/** The database column is a signed 32-bit integer. */
export const MAX_MINOR = 2_147_483_647
export const amountMinor = z
  .number()
  .int()
  .positive('Amount must be greater than 0')
  .max(MAX_MINOR, 'Amount must be 21,474,836.47 or less')
export const idText = z.string().min(1).max(64)
export const styleText = z.string().max(40)
