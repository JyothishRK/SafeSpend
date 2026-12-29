/**
 * Renewing and ending sign-ins. Both take a lock on the account first, so that a sign-in cannot be renewed at
 * the very moment it is ended and outlive that. A change of password takes the same lock by updating the
 * account before it ends the sign-ins.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from './prisma.js'
import { forgetSessions } from './sessions.js'

/** A client that lost the answer may use its old token again this long. */
const ROTATION_GRACE_MS = 2 * 60_000

type Family = { userId: string; familyId: string }

const lockAccount = (tx: Prisma.TransactionClient, userId: string) =>
  tx.$queryRaw`SELECT 1 FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`

/** Read after the lock, as a statement of its own, so that it sees a token that was just made. */
const revoke = (tx: Prisma.TransactionClient, { userId, familyId }: Family) =>
  tx.refreshToken.updateMany({ where: { userId, familyId, revokedAt: null }, data: { revokedAt: new Date() } })

export async function endSession(family: Family) {
  await prisma.$transaction(async (tx) => {
    await lockAccount(tx, family.userId)
    await revoke(tx, family)
  })
  forgetSessions()
}

/**
 * Puts `next` in the place of a token. Single use, with a short grace. Use after that is a sign of theft and
 * ends the whole sign-in ("reused"). "ended" means it was signed out.
 */
export async function renewSession(
  old: Family & { id: string },
  next: Prisma.RefreshTokenUncheckedCreateInput & { tokenHash: string },
): Promise<'renewed' | 'ended' | 'reused'> {
  const result = await prisma.$transaction(async (tx) => {
    await lockAccount(tx, old.userId)
    const now = await tx.refreshToken.findUnique({ where: { id: old.id } })
    if (!now) return 'ended'
    if (!now.revokedAt) {
      await tx.refreshToken.update({ where: { id: old.id }, data: { revokedAt: new Date(), replacedBy: next.tokenHash } })
    } else if (!now.replacedBy || Date.now() - now.revokedAt.getTime() >= ROTATION_GRACE_MS) {
      await revoke(tx, old)
      return 'reused'
    } else if (!(await tx.refreshToken.count({ where: { userId: old.userId, familyId: old.familyId, revokedAt: null } }))) {
      return 'ended'
    }
    await tx.refreshToken.create({ data: next })
    return 'renewed'
  })
  if (result === 'reused') forgetSessions()
  return result
}
