/** Every limit in one place. docs/05-SECURITY.md explains the numbers. */
import type { NextFunction, Request, Response } from 'express'
import { byIp, clientIp, rateLimit } from './rateLimit.js'

const MINUTE = 60_000
const HOUR = 60 * MINUTE

const emailOf = (req: Request) => {
  const email = (req.body as { email?: unknown } | undefined)?.email
  return typeof email === 'string' ? email.trim().toLowerCase().slice(0, 320) : ''
}

type Limiter = (req: Request, res: Response, next: NextFunction) => void

/** Runs limiters in turn; the first that is used up throws. */
const all = (...limiters: Limiter[]): Limiter => (req, res, next) => {
  for (const limiter of limiters) limiter(req, res, () => {})
  next()
}

/**
 * Password attempts, shared by the app's login and the Claude sign-in page, so that using both
 * gives no extra tries. The tight limit is for an address and account together: a stranger who
 * guesses cannot lock the owner out. The wide one stops a guess spread over many addresses.
 */
export const passwordAttempts = all(
  rateLimit(5, MINUTE, (req) => `${clientIp(req)} ${emailOf(req)}`),
  rateLimit(60, HOUR, byIp),
  rateLimit(100, HOUR, emailOf),
)
/** New accounts. Mobile carriers put many people behind one address, so not lower. */
export const signUps = rateLimit(10, HOUR, byIp)
export const resetRequests = all(rateLimit(10, HOUR, byIp), rateLimit(3, HOUR, emailOf))
export const resetAttempts = rateLimit(10, 15 * MINUTE, byIp)
export const tokenRefresh = rateLimit(60, MINUTE, byIp)
/** Changing a password or deleting an account checks the current password. By signed-in user. */
export const passwordChecks = rateLimit(5, 15 * MINUTE)
/** Files are built in memory. */
export const exports_ = rateLimit(10, 10 * MINUTE)
export const pushTests = rateLimit(5, 10 * MINUTE)

/** Backstop for the REST API. */
export const api = rateLimit(300, MINUTE)

/** Claude calls these from a few shared addresses for all its users, so they stay wide. */
export const oauthPages = rateLimit(60, MINUTE, byIp)
export const oauthMachine = rateLimit(1200, MINUTE, byIp)
export const mcpUnauthenticated = rateLimit(3000, MINUTE, byIp)
/** By user; writes have their own limit, so a runaway loop cannot fill an account. */
export const mcpCalls = rateLimit(120, MINUTE, (req) => req.userId)
export const mcpWritesPerHour = 200
