/**
 * Starting, renewing and ending sign-ins. Each takes a lock on the account first, so that none can slip past a
 * sign-out or a change of password that happens at the very same moment. A change of password takes the same
 * lock by updating the account before it ends the sign-ins.
 */
import type { Prisma } from '@prisma/client'
import { prisma } from './prisma.js'
import { forgetSessions } from './sessions.js'

/** A client that lost the answer may use its old token again this long. */
const ROTATION_GRACE_MS = 2 * 60_000

type Family = { userId: string; familyId: string }

type NewToken = Prisma.RefreshTokenUncheckedCreateInput & { tokenHash: string }
type Tx = Prisma.TransactionClient

const queues = new Map<string, Promise<unknown>>()

/**
 * One at a time for each account. They wait here and not in the database, where many for one account would
 * take up every connection.
 */
async function locked<T>(userId: string, work: (tx: Tx, account?: { passwordHash: string }) => Promise<T>): Promise<T> {
  const mine = (queues.get(userId) ?? Promise.resolve()).then(() =>
    prisma.$transaction(async (tx) => {
      const [account] = await tx.$queryRaw<{ passwordHash: string }[]>`SELECT "passwordHash" FROM "User" WHERE "id" = ${userId} FOR NO KEY UPDATE`
      return work(tx, account)
    }, { maxWait: 5_000, timeout: 10_000 }),
  )
  const settled = mine.catch(() => {})
  queues.set(userId, settled)
  try {
    return await mine
  } finally {
    if (queues.get(userId) === settled) queues.delete(userId)
  }
}

/** Read after the lock, as a statement of its own, so that it sees a token that was just made. */
const revoke = (tx: Tx, { userId, familyId }: Family) =>
  tx.refreshToken.updateMany({ where: { userId, familyId, revokedAt: null }, data: { revokedAt: new Date() } })

/** False if the password is no longer the one that `user` signed in with. */
export function startSession(
  user: { id: string; passwordHash: string },
  token: NewToken,
  about: Omit<Prisma.SessionUncheckedCreateInput, 'id' | 'userId'>,
): Promise<boolean> {
  return locked(user.id, async (tx, account) => {
    if (account?.passwordHash !== user.passwordHash) return false
    await tx.refreshToken.create({ data: token })
    // The session has the family's id, so that removing it signs that device or Claude out.
    await tx.session.create({ data: { ...about, id: token.familyId, userId: user.id } })
    return true
  })
}

export async function endSession(family: Family) {
  const { userId, familyId } = family
  // Without a token left there is nothing to end, and nothing that could be renewed.
  if (await prisma.refreshToken.count({ where: { userId, familyId, revokedAt: null } })) {
    await locked(userId, (tx) => revoke(tx, family))
  }
  forgetSessions()
}

/**
 * Puts `next` in the place of a token. Single use, with a short grace. Use after that is a sign of theft and
 * ends the whole sign-in ("reused"). "ended" means it was signed out.
 */
export async function renewSession(
  old: Family & { id: string },
  next: NewToken,
): Promise<'renewed' | 'ended' | 'reused'> {
  const result = await locked(old.userId, async (tx) => {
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
