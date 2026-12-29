import { afterEach, describe, expect, it, vi } from 'vitest'

process.env.DATABASE_URL ??= 'postgresql://test@localhost/test' // never connected to

describe('cookieOpts', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.resetModules()
  })

  it('uses SameSite=Lax and insecure in development', async () => {
    vi.stubEnv('NODE_ENV', 'development')
    const { cookieOpts } = await import('./auth.js')
    expect(cookieOpts(true)).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/api/v1/auth',
      maxAge: 30 * 24 * 60 * 60 * 1000,
    })
    expect(cookieOpts(false)).toEqual({
      httpOnly: true,
      secure: false,
      sameSite: 'lax',
      path: '/api/v1/auth',
    })
  })

  it('uses SameSite=None and Secure in production (set + clear mirror attrs)', async () => {
    vi.stubEnv('NODE_ENV', 'production')
    // env.isProd is evaluated at module load from NODE_ENV
    vi.resetModules()
    const { cookieOpts } = await import('./auth.js')
    const set = cookieOpts(true)
    const clear = cookieOpts(false)
    expect(set).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/api/v1/auth',
    })
    expect(set).toHaveProperty('maxAge')
    expect(clear).toEqual({
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/api/v1/auth',
    })
  })
})
