/**
 * Whether a sign-in still stands. An access token names its refresh-token family (`sid`), so signing out,
 * removing a session or changing the password ends it at once, not when the token runs out.
 */
import { prisma } from './prisma.js'

const TRUST_MS = 30_000
const MAX_CACHED = 10_000
const live = new Map<string, number>()

export async function isSessionLive(familyId: string): Promise<boolean> {
  if ((live.get(familyId) ?? 0) > Date.now()) return true
  const count = await prisma.refreshToken.count({
    where: { familyId, revokedAt: null, expiresAt: { gt: new Date() } },
  })
  if (count === 0) return false
  if (live.size >= MAX_CACHED) live.clear()
  live.set(familyId, Date.now() + TRUST_MS)
  return true
}

/** Call after revoking tokens, so that nobody is trusted from the cache. */
export function forgetSessions() {
  live.clear()
}
