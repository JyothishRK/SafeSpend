import { z } from 'zod'

/**
 * An array whose length is checked before its items. Checking every item of a list that is too long,
 * and reporting a problem for each, would let a small request use up all memory.
 */
export function boundedArray<T extends z.ZodType>(item: T, max: number, message = `At most ${max} items`) {
  return z.array(z.unknown()).max(max, message).pipe(z.array(item))
}

/**
 * Ten billion in main units: a good monthly income in any currency. A number holds sums exactly up to 2^53,
 * which is 9,000 amounts of this size.
 */
export const MAX_MINOR = 1_000_000_000_000
export const amountMinor = z
  .number()
  .int()
  .positive('Amount must be greater than 0')
  .max(MAX_MINOR, 'Amount must be 10,000,000,000 or less')
/** When a rule is next due. The hourly job counts on from here, so it cannot start centuries ago. */
export const dueAt = z
  .string()
  .datetime()
  .refine((v) => v >= '2000', 'Invalid next date')
/** Any id in the 8-4-4-4-12 form. `z.uuid()` also checks the version digits, which could refuse an id that is already stored. */
export const uuidText = z.guid()
export const idText = z.string().min(1).max(64)
export const styleText = z.string().max(40)

/**
 * C0/C1 control bytes and DEL (tab/newline/CR excepted, for multi-line notes). Postgres's text columns
 * reject a bare NUL outright, and a whole batch create failed on a DB error from just one such row — this
 * catches it per field instead, so one bad item is rejected on its own rather than jamming its neighbours.
 */
const CONTROL_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F-\x9F]/
export const noControlChars = (v: string) => !CONTROL_CHARS.test(v)
export const CONTROL_CHARS_MESSAGE = 'Contains control characters'
