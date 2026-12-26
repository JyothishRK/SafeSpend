import { HttpError } from './errors.js'
import { prisma } from './prisma.js'

/** Far above real use. They keep one account from filling the database that all share. */
export const QUOTAS = { expense: 50_000, category: 200, recurringRule: 200 } as const

export async function assertRoom(userId: string, kind: keyof typeof QUOTAS, adding = 1) {
  const where = { userId }
  const count =
    kind === 'expense'
      ? await prisma.expense.count({ where })
      : kind === 'category'
        ? await prisma.category.count({ where })
        : await prisma.recurringRule.count({ where })
  if (count + adding > QUOTAS[kind]) {
    throw new HttpError('VALIDATION_ERROR', `This account has reached the limit of ${QUOTAS[kind].toLocaleString('en-US')} for this kind of entry. This cannot be saved`)
  }
}
