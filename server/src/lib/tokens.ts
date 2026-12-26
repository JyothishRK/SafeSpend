import { createHash, randomBytes } from 'node:crypto'
import jwt from 'jsonwebtoken'
import { env } from '../env.js'

export interface AccessPayload {
  sub: string
  email: string
  /** Refresh-token family of this sign-in. Tokens from before it was added have none. */
  sid?: string
}

export function signAccessToken(payload: AccessPayload): string {
  // HS256 in dev; swap to RS256 key pair for multi-service production
  return jwt.sign(payload, env.jwtSecret, { expiresIn: '14d' })
}

export function verifyAccessToken(token: string): AccessPayload {
  const decoded = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] })
  if (typeof decoded === 'string' || !decoded.sub) throw new Error('bad token')
  // App tokens carry no audience. One that does belongs to the MCP connector and must not open the REST API.
  if (decoded.aud) throw new Error('wrong audience')
  const { email, sid } = decoded as { email?: string; sid?: string }
  return { sub: decoded.sub, email: email ?? '', ...(sid && { sid }) }
}

/** Access token for the MCP connector, bound to that one resource (RFC 8707). */
export function signMcpToken(userId: string, sid: string, audience: string, ttlSeconds: number): string {
  return jwt.sign({ sub: userId, sid }, env.jwtSecret, { audience, expiresIn: ttlSeconds })
}

export function verifyMcpToken(token: string, audience: string): { sub: string; sid?: string } {
  const decoded = jwt.verify(token, env.jwtSecret, { audience, algorithms: ['HS256'] })
  if (typeof decoded === 'string' || !decoded.sub) throw new Error('bad token')
  return { sub: decoded.sub, sid: (decoded as { sid?: string }).sid }
}

/** Opaque 256-bit token; only its sha256 is stored. */
export function newOpaqueToken(): { token: string; hash: string } {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: sha256(token) }
}

export function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex')
}
