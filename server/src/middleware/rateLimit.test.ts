import type { NextFunction, Request, Response } from 'express'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { rateLimit } from './rateLimit.js'

function fakeReq(ip: string, path: string): Request {
  return { ip, path } as Request
}

const res = {} as Response

describe('rateLimit', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('allows requests under the limit', () => {
    const limiter = rateLimit(3, 60_000)
    const next = vi.fn()
    for (let i = 0; i < 3; i++) limiter(fakeReq('1.1.1.1', '/x'), res, next as NextFunction)
    expect(next).toHaveBeenCalledTimes(3)
  })

  it('throws once the limit is exceeded', () => {
    const limiter = rateLimit(2, 60_000)
    const next = vi.fn()
    limiter(fakeReq('1.1.1.1', '/x'), res, next as NextFunction)
    limiter(fakeReq('1.1.1.1', '/x'), res, next as NextFunction)
    expect(() => limiter(fakeReq('1.1.1.1', '/x'), res, next as NextFunction)).toThrow(
      'Too many attempts',
    )
    expect(next).toHaveBeenCalledTimes(2)
  })

  it('keys by ip + path — different paths get independent limits', () => {
    const limiter = rateLimit(1, 60_000)
    const next = vi.fn()
    limiter(fakeReq('1.1.1.1', '/a'), res, next as NextFunction)
    expect(() => limiter(fakeReq('1.1.1.1', '/a'), res, next as NextFunction)).toThrow()
    expect(() => limiter(fakeReq('1.1.1.1', '/b'), res, next as NextFunction)).not.toThrow()
  })

  it('keys by ip — different IPs get independent limits', () => {
    const limiter = rateLimit(1, 60_000)
    const next = vi.fn()
    limiter(fakeReq('1.1.1.1', '/a'), res, next as NextFunction)
    expect(() => limiter(fakeReq('2.2.2.2', '/a'), res, next as NextFunction)).not.toThrow()
  })

  it('does not give another spelling of a path a fresh budget', () => {
    const limiter = rateLimit(1, 60_000)
    const next = vi.fn()
    limiter(fakeReq('1.1.1.1', '/login'), res, next as NextFunction)
    expect(() => limiter(fakeReq('1.1.1.1', '/LogIn/'), res, next as NextFunction)).toThrow()
  })

  it('resets after the window elapses', () => {
    const limiter = rateLimit(1, 60_000)
    const next = vi.fn()
    limiter(fakeReq('1.1.1.1', '/a'), res, next as NextFunction)
    vi.advanceTimersByTime(60_001)
    expect(() => limiter(fakeReq('1.1.1.1', '/a'), res, next as NextFunction)).not.toThrow()
  })
})
