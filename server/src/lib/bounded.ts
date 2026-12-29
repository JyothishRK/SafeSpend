import { z } from 'zod'

/**
 * An array whose length is checked before its items. Checking every item of a list that is too long,
 * and reporting a problem for each, would let a small request use up all memory.
 */
export function boundedArray<T extends z.ZodType>(item: T, max: number, message = `At most ${max} items`) {
  return z.array(z.unknown()).max(max, message).pipe(z.array(item))
}

/** The database column is a signed 32-bit integer. */
export const MAX_MINOR = 2_147_483_647
export const amountMinor = z
  .number()
  .int()
  .positive('Amount must be greater than 0')
  .max(MAX_MINOR, 'Amount must be 21,474,836.47 or less')
/** When a rule is next due. The hourly job counts on from here, so it cannot start centuries ago. */
export const dueAt = z
  .string()
  .datetime()
  .refine((v) => v >= '2000', 'Invalid next date')
/** Any id in the 8-4-4-4-12 form. `z.uuid()` also checks the version digits, which could refuse an id that is already stored. */
export const uuidText = z.guid()
export const idText = z.string().min(1).max(64)
export const styleText = z.string().max(40)
