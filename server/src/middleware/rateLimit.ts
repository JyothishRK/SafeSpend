import type { NextFunction, Request, Response } from 'express'
import { HttpError } from '../lib/errors.js'

/**
 * Minimal in-memory sliding-window limiter for auth routes. Per-process only —
 * put a shared store (Redis) behind this interface when running >1 instance.
 */
export function rateLimit(max: number, windowMs: number) {
  const hits = new Map<string, number[]>()

  setInterval(() => {
    const cutoff = Date.now() - windowMs
    for (const [key, times] of hits) {
      const alive = times.filter((t) => t > cutoff)
      if (alive.length === 0) hits.delete(key)
      else hits.set(key, alive)
    }
  }, windowMs).unref()

  return (req: Request, _res: Response, next: NextFunction) => {
    const key = `${req.ip}:${req.path}`
    const now = Date.now()
    const times = (hits.get(key) ?? []).filter((t) => t > now - windowMs)
    if (times.length >= max) {
      throw new HttpError('RATE_LIMITED', 'Too many attempts — try again in a minute')
    }
    times.push(now)
    hits.set(key, times)
    next()
  }
}
