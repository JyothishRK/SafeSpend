/**
 * Password hashing with Node's built-in scrypt (N=2^15, r=8, p=1) — no
 * native-build dependencies. Format: scrypt$N$salt$hash (params embedded so
 * they can be raised later without invalidating old hashes).
 */
import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto'
import { HttpError } from './errors.js'

const N = 2 ** 15
const KEYLEN = 64

/** Off the event loop: one hash takes some 70 ms, which would hold up every other request. */
const deriveNow = (password: string, salt: string, options: ScryptOptions) =>
  new Promise<Buffer>((resolve, reject) =>
    scrypt(password, salt, KEYLEN, options, (err, key) => (err ? reject(err) : resolve(key))),
  )

/** Each waiting request keeps its body in memory, up to 2 MB for a guest upgrade. */
const MAX_WAITING = 40
let waiting = 0
let last: Promise<unknown> = Promise.resolve()

/**
 * One at a time. Several at once finish no sooner on a server with a fraction of a processor, and they
 * would leave next to nothing for people who are already signed in.
 */
function derive(password: string, salt: string, options: ScryptOptions): Promise<Buffer> {
  if (waiting >= MAX_WAITING) {
    return Promise.reject(new HttpError('UNAVAILABLE', 'SafeSpend is very busy right now. Try again in a minute'))
  }
  waiting++
  const mine = last.then(() => deriveNow(password, salt, options)).finally(() => waiting--)
  last = mine.catch(() => {})
  return mine
}

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16).toString('hex')
  const hash = (await derive(password, salt, { N, maxmem: 128 * N * 8 * 2 })).toString('hex')
  return `scrypt$${N}$${salt}$${hash}`
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, nStr, salt, hash] = stored.split('$')
  if (scheme !== 'scrypt' || !nStr || !salt || !hash) return false
  const n = Number(nStr)
  const candidate = await derive(password, salt, { N: n, maxmem: 128 * n * 8 * 2 })
  return timingSafeEqual(candidate, Buffer.from(hash, 'hex'))
}

const dummyHash = hashPassword(randomBytes(16).toString('hex'))

/** For sign-in: takes as long for an unknown account as for a known one, so timing tells nothing. */
export async function checkLogin(password: string, stored: string | undefined): Promise<boolean> {
  const matches = await verifyPassword(password, stored ?? (await dummyHash))
  return matches && stored !== undefined
}
