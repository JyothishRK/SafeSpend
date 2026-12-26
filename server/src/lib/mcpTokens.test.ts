import { beforeAll, describe, expect, it } from 'vitest'

process.env.JWT_SECRET ??= 'test-secret'
let t: typeof import('./tokens.js')
beforeAll(async () => {
  t = await import('./tokens.js')
})

describe('connector tokens', () => {
  const aud = 'https://api.test/mcp'

  it('round-trips for its own audience', () => {
    expect(t.verifyMcpToken(t.signMcpToken('u1', 'f1', aud, 60), aud)).toEqual({ sub: 'u1', sid: 'f1' })
  })
  it('is refused for another audience, and after it expires', () => {
    expect(() => t.verifyMcpToken(t.signMcpToken('u1', 'f1', aud, 60), 'https://other.test/mcp')).toThrow()
    expect(() => t.verifyMcpToken(t.signMcpToken('u1', 'f1', aud, -1), aud)).toThrow()
  })
  it('keeps app and connector tokens apart in both directions', () => {
    expect(() => t.verifyAccessToken(t.signMcpToken('u1', 'f1', aud, 60))).toThrow('wrong audience')
    expect(() => t.verifyMcpToken(t.signAccessToken({ sub: 'u1', email: 'a@b.co' }), aud)).toThrow()
  })
})
