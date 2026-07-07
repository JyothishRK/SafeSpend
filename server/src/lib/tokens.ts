import { createHash, randomBytes } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { env } from '../env.js'

export interface AccessPayload {
  sub: string
  email: string
}

export function signAccessToken(payload: AccessPayload): string {
  // HS256 in dev; swap to RS256 key pair for multi-service production
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '15m' })
}

export function verifyAccessToken(token: string): AccessPayload {
  const decoded = jwt.verify(token, env.jwtSecret)
  if (typeof decoded === 'string' || !decoded.sub) throw new Error('bad token')
  return { sub: decoded.sub, email: (decoded as { email?: string }).email ?? '' }
}

/** Opaque 256-bit token; only its sha256 is stored. */
export function newOpaqueToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: sha256(token) }
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}
