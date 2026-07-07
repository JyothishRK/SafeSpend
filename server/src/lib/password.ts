/**
 * Password hashing with Node's built-in scrypt (N=2^15, r=8, p=1) — no
 * native-build dependencies. Format: scrypt$N$salt$hash (params embedded so
 * they can be raised later without invalidating old hashes).
 */
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto'

const N = 2 ** 15
const KEYLEN = 64

export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString('hex')
  const hash = scryptSync(password, salt, KEYLEN, { N, maxmem: 128 * N * 8 * 2 }).toString('hex')
  return `scrypt$${N}$${salt}$${hash}`
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, nStr, salt, hash] = stored.split('$')
  if (scheme !== 'scrypt' || !nStr || !salt || !hash) return false
  const n = Number(nStr)
  const candidate = scryptSync(password, salt, KEYLEN, { N: n, maxmem: 128 * n * 8 * 2 })
  return timingSafeEqual(candidate, Buffer.from(hash, 'hex'))
}
