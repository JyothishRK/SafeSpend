import type { NextFunction, Request, Response } from 'express'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

process.env.JWT_SECRET ??= 'test-secret'
process.env.RENDER = 'true'
let m: typeof import('./rateLimit.js')
let tokens: typeof import('../lib/tokens.js')
beforeAll(async () => {
  m = await import('./rateLimit.js')
  tokens = await import('../lib/tokens.js')
})

const req = (ip: string, headers: Record<string, string> = {}) => ({ ip: '10.0.0.1', headers: { 'cf-connecting-ip': ip, ...headers } }) as unknown as Request
function fakeRes() {
  const headers = new Map<string, unknown>()
  return { headers, setHeader: (k: string, v: unknown) => headers.set(k, v), getHeader: (k: string) => headers.get(k) } as unknown as Response & { headers: Map<string, unknown> }
}
const next = () => vi.fn() as unknown as NextFunction

describe('clientIp', () => {
  it('uses the address Cloudflare sets, never X-Forwarded-For', () => {
    expect(m.clientIp(req('1.2.3.4', { 'x-forwarded-for': '9.9.9.9' }))).toBe('1.2.3.4')
  })
  it('falls back to the socket when the header is not an address', () => {
    expect(m.clientIp(req('nonsense'))).toBe('10.0.0.1')
  })
  it('counts an IPv6 /64 as one visitor', () => {
    expect(m.clientIp(req('2001:db8:1:2::1'))).toBe('2001:db8:1:2::/64')
    expect(m.clientIp(req('2001:0db8:0001:0002:aaaa::9'))).toBe('2001:db8:1:2::/64')
    expect(m.clientIp(req('2001:db8::1'))).toBe('2001:db8:0:0::/64')
    expect(m.clientIp(req('::1'))).toBe('0:0:0:0::/64')
  })
})

describe('rateLimit', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('allows up to the limit, then refuses and says how long to wait', () => {
    const limiter = m.rateLimit(2, 60_000)
    const go = next()
    limiter(req('1.1.1.1'), fakeRes(), go)
    limiter(req('1.1.1.1'), fakeRes(), go)
    const res = fakeRes()
    expect(() => limiter(req('1.1.1.1'), res, go)).toThrow('Too many attempts')
    expect(go).toHaveBeenCalledTimes(2)
    expect(res.headers.get('Retry-After')).toBe(60)
    expect(res.headers.get('RateLimit-Remaining')).toBe(0)
  })
  it('keeps addresses apart', () => {
    const limiter = m.rateLimit(1, 60_000)
    limiter(req('1.1.1.1'), fakeRes(), next())
    expect(() => limiter(req('2.2.2.2'), fakeRes(), next())).not.toThrow()
  })
  it('counts signed-in people by account, and a false token by address', () => {
    const limiter = m.rateLimit(1, 60_000)
    const as = (sub: string) => ({ authorization: `Bearer ${tokens.signAccessToken({ sub, email: '' })}` })
    limiter(req('1.1.1.1', as('a')), fakeRes(), next())
    expect(() => limiter(req('1.1.1.1', as('b')), fakeRes(), next())).not.toThrow()
    expect(() => limiter(req('3.3.3.3', as('a')), fakeRes(), next())).toThrow()
    limiter(req('4.4.4.4', { authorization: 'Bearer x' }), fakeRes(), next())
    expect(() => limiter(req('4.4.4.4', { authorization: 'Bearer y' }), fakeRes(), next())).toThrow()
  })
  it('opens again after the window', () => {
    const limiter = m.rateLimit(1, 60_000)
    limiter(req('1.1.1.1'), fakeRes(), next())
    vi.advanceTimersByTime(60_001)
    expect(() => limiter(req('1.1.1.1'), fakeRes(), next())).not.toThrow()
  })
  it('shows the tightest of several limits', () => {
    const res = fakeRes()
    m.rateLimit(300, 60_000)(req('1.1.1.1'), res, next())
    m.rateLimit(5, 60_000)(req('1.1.1.1'), res, next())
    expect(res.headers.get('RateLimit-Limit')).toBe(5)
  })
})
