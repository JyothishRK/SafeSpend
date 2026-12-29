import { describe, expect, it } from 'vitest'
import { checkLogin, hashPassword, verifyPassword } from './password.js'

describe('passwords', () => {
  it('checks several at once and each against its own hash', async () => {
    const [a, b] = await Promise.all([hashPassword('first-one'), hashPassword('second-one')])
    expect(await Promise.all([verifyPassword('first-one', a), verifyPassword('first-one', b), verifyPassword('second-one', b)])).toEqual([true, false, true])
    expect(await checkLogin('first-one', undefined)).toBe(false)
  })

  it('turns people away when too many are waiting, and then goes on', async () => {
    const all = await Promise.allSettled(Array.from({ length: 45 }, () => verifyPassword('x', 'scrypt$2$salt$00')))
    const busy = all.filter((r) => r.status === 'rejected' && r.reason.code === 'UNAVAILABLE')
    expect(busy).toHaveLength(5)
    expect(await verifyPassword('again', await hashPassword('again'))).toBe(true)
  })

  it('goes on after a hash that cannot be computed', async () => {
    await expect(verifyPassword('x', 'scrypt$3$salt$00')).rejects.toThrow()
    expect(await verifyPassword('again', await hashPassword('again'))).toBe(true)
  })
})
