import { describe, expect, it, vi } from 'vitest'

vi.mock('../env.js', () => ({ env: { isProd: false, timeZone: 'Asia/Kolkata' } }))
vi.mock('../lib/prisma.js', () => ({ prisma: {} }))

const { createUser, registerSchema, withPasswordHash } = await import('./auth.js')

async function signUp(more: Record<string, unknown>) {
  const create = vi.fn(async ({ data }) => data)
  const db = { user: { findUnique: async () => null, create } } as never
  const input = registerSchema.parse({ name: 'Asha', email: 'a@b.co', password: 'longenough', ...more })
  const { currency, timeZone } = await createUser(await withPasswordHash(input), db)
  return { currency, timeZone }
}

describe('a new account', () => {
  it('starts with the currency and time zone of the browser', async () => {
    expect(await signUp({ timeZone: 'Europe/Berlin' })).toEqual({ currency: 'EUR', timeZone: 'Europe/Berlin' })
    expect(await signUp({ timeZone: 'UTC' })).toEqual({ currency: 'USD', timeZone: 'UTC' })
  })

  it('keeps the currency a guest already used', async () => {
    expect(await signUp({ timeZone: 'Asia/Kolkata', currency: 'AED' })).toEqual({ currency: 'AED', timeZone: 'Asia/Kolkata' })
    await expect(signUp({ currency: 'XYZ' })).rejects.toThrow('Unknown currency')
  })

  it('is not stopped by an unknown time zone, and starts in dollars', async () => {
    for (const timeZone of ['', 'Etc/Unknown', 7]) {
      expect(await signUp({ timeZone })).toEqual({ currency: 'USD', timeZone: null })
    }
  })

  it('from an app version that reports no time zone gets what the database has', async () => {
    expect(await signUp({})).toEqual({ currency: undefined, timeZone: undefined })
  })
})
