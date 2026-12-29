/**
 * Whether a sign-in still stands. An access token names its refresh-token family (`sid`), so signing out,
 * removing a session or changing the password ends it at once, not when the token runs out.
 */
import { prisma } from './prisma.js'

const TRUST_MS = 30_000
const MAX_CACHED = 10_000
const live = new Map<string, number>()
let timesForgotten = 0

export async function isSessionLive(userId: string, familyId: string): Promise<boolean> {
  if ((live.get(familyId) ?? 0) > Date.now()) return true
  // With the user, so that the index on both is used. Tokens are kept, and the table only grows.
  const before = timesForgotten
  const count = await prisma.refreshToken.count({
    where: { userId, familyId, revokedAt: null, expiresAt: { gt: new Date() } },
  })
  if (count === 0) return false
  // Someone signed out while the database was answering. It may have been this session, so ask again next time.
  if (timesForgotten !== before) return true
  if (live.size >= MAX_CACHED) live.clear()
  live.set(familyId, Date.now() + TRUST_MS)
  return true
}

/** Call after revoking tokens, so that nobody is trusted from the cache. */
export function forgetSessions() {
  timesForgotten++
  live.clear()
}
