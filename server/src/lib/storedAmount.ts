import { z } from 'zod'
import { fromWire, sumOf, toWire, type WireAmount } from './amount.js'
import { MAX_MINOR } from './bounded.js'
import { HttpError } from './errors.js'

export interface StoredAmount {
  amount: number
  mils: number
}

/** The fields of an amount in a request. `storedAmount` makes the columns of them, and refuses zero. */
export const amountFields = {
  amount: z.number().int().min(0, 'Amount must be greater than 0').max(MAX_MINOR, 'Amount must be 10,000,000,000 or less'),
  /** The same amount in thousandths. App versions from before it leave it out, or send back the one they were given. */
  thousandths: z.number().int().min(0).max(MAX_MINOR * 10 + 9).optional(),
}

/** The columns for an amount that this server worked out itself. */
export const columnsOf = (amount: number): StoredAmount => {
  const wire = toWire(amount)
  if (wire.thousandths <= 0) {
    throw new HttpError('VALIDATION_ERROR', 'Amount must be greater than 0', [
      { field: 'amount', message: 'Amount must be greater than 0' },
    ])
  }
  return { amount: wire.amount, mils: wire.thousandths % 10 }
}

/**
 * What to save. `before` is the saved amount that this replaces: an app version that knows no third decimal
 * sends the hundredths alone, and when those did not change, neither did the amount.
 */
export function storedAmount(wire: WireAmount, before?: StoredAmount | null): StoredAmount {
  if (wire.thousandths === undefined && before && before.amount === wire.amount) return columnsOf(exact(before))
  return columnsOf(fromWire(wire))
}

/** A saved amount as one number. */
export const exact = (row: StoredAmount) => row.amount + (row.mils ?? 0) / 10

export const totalOf = (rows: StoredAmount[]) => sumOf(rows.map(exact))

/** The total that the database worked out. Its sums are not turned into numbers by themselves. */
export const summed = (sum: { amount: bigint | number | null; mils: number | null }) =>
  sumOf([Number(sum.amount ?? 0), (sum.mils ?? 0) / 10])
