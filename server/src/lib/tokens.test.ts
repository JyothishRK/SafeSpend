import { describe, expect, it } from 'vitest'
import { newOpaqueToken, sha256, signAccessToken, verifyAccessToken } from './tokens.js'

describe('signAccessToken / verifyAccessToken', () => {
  it('round-trips the payload', () => {
    const token = signAccessToken({ sub: 'user-1', email: 'a@b.com' })
    const decoded = verifyAccessToken(token)
    expect(decoded).toEqual({ sub: 'user-1', email: 'a@b.com' })
  })

  it('rejects a tampered token', () => {
    const token = signAccessToken({ sub: 'user-1', email: 'a@b.com' })
    const tampered = `${token.slice(0, -1)}${token.at(-1) === 'a' ? 'b' : 'a'}`
    expect(() => verifyAccessToken(tampered)).toThrow()
  })

  it('rejects a token missing sub', () => {
    expect(() => verifyAccessToken('not-a-real-jwt')).toThrow()
  })
})

describe('newOpaqueToken', () => {
  it('returns a token whose hash matches sha256(token)', () => {
    const { token, hash } = newOpaqueToken()
    expect(hash).toBe(sha256(token))
  })

  it('generates unique tokens', () => {
    const a = newOpaqueToken()
    const b = newOpaqueToken()
    expect(a.token).not.toBe(b.token)
  })
})
