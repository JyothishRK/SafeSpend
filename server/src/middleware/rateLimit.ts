import { isIP } from 'node:net'
import type { NextFunction, Request, Response } from 'express'
import { env } from '../env.js'
import { HttpError } from '../lib/errors.js'
import { verifyAccessToken } from '../lib/tokens.js'

/**
 * The visitor's address. Render's edge is Cloudflare, which sets CF-Connecting-IP itself and refuses a
 * request that brings its own. X-Forwarded-For is never read: Render keeps whatever the caller wrote in it.
 */
export function clientIp(req: Request): string {
  const header = env.onRender ? req.headers['cf-connecting-ip'] : undefined
  const ip = typeof header === 'string' && isIP(header) ? header : (req.ip ?? 'unknown')
  if (isIP(ip) !== 6 || ip.startsWith('::ffff:')) return ip
  // One IPv6 customer holds at least a /64, so single addresses are no limit at all.
  const [head = '', tail] = ip.split('::')
  const left = head ? head.split(':') : []
  const right = tail ? tail.split(':') : []
  const full = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill('0'), ...right]
  return `${full.slice(0, 4).map((g) => Number.parseInt(g || '0', 16).toString(16)).join(':')}::/64`
}

export const byIp = (req: Request) => `ip:${clientIp(req)}`

/** The signed-in user where there is one, so that people behind one address don't share a limit. */
export function byUserOrIp(req: Request): string {
  const header = req.headers.authorization
  if (header?.startsWith('Bearer ')) {
    try {
      return `user:${verifyAccessToken(header.slice(7)).sub}`
    } catch {
      /* not a valid app token: count it by address */
    }
  }
  return byIp(req)
}

/** Keys are capped so that a flood of addresses cannot fill the memory. */
const MAX_KEYS = 50_000

/**
 * In-memory sliding-window limiter. Per process only: put a shared store (Redis) behind this
 * interface before running more than one instance.
 */
export function rateLimit(max: number, windowMs: number, keyOf: (req: Request) => string = byUserOrIp) {
  const hits = new Map<string, number[]>()

  setInterval(() => {
    const cutoff = Date.now() - windowMs
    for (const [key, times] of hits) {
      if ((times.at(-1) ?? 0) <= cutoff) hits.delete(key)
    }
  }, Math.min(windowMs, 60_000)).unref()

  return (req: Request, res: Response, next: NextFunction) => {
    const key = keyOf(req)
    const now = Date.now()
    const times = (hits.get(key) ?? []).filter((t) => t > now - windowMs)
    const resetS = Math.max(1, Math.ceil(((times[0] ?? now) + windowMs - now) / 1000))
    const allowed = times.length < max
    if (allowed) times.push(now)
    // Several limiters can run for one request: the headers show the tightest one.
    const remaining = max - times.length
    const shown = Number(res.getHeader('RateLimit-Remaining') ?? Infinity)
    if (remaining < shown || !allowed) {
      res.setHeader('RateLimit-Limit', max)
      res.setHeader('RateLimit-Remaining', remaining)
      res.setHeader('RateLimit-Reset', resetS)
    }
    if (!allowed) {
      res.setHeader('Retry-After', resetS)
      throw new HttpError('RATE_LIMITED', `Too many attempts. Try again in ${waitText(resetS)}`)
    }
    hits.delete(key) // re-inserted, so that the map stays ordered by last use
    if (hits.size >= MAX_KEYS) hits.delete(hits.keys().next().value!)
    hits.set(key, times)
    next()
  }
}

const waitText = (s: number) => {
  if (s <= 60) return 'a minute'
  const minutes = Math.ceil(s / 60)
  return minutes < 60 ? `${minutes} minutes` : 'an hour'
}
