import { describe, expect, it } from 'vitest'
import { checkLogin, hashPassword, verifyPassword } from './password.js'

describe('passwords', () => {
  it('checks several at once and each against its own hash', async () => {
    const [a, b] = await Promise.all([hashPassword('first-one'), hashPassword('second-one')])
    expect(await Promise.all([verifyPassword('first-one', a), verifyPassword('first-one', b), verifyPassword('second-one', b)])).toEqual([true, false, true])
    expect(await checkLogin('first-one', undefined)).toBe(false)
  })

  it('goes on after a hash that cannot be computed', async () => {
    await expect(verifyPassword('x', 'scrypt$3$salt$00')).rejects.toThrow()
    expect(await verifyPassword('again', await hashPassword('again'))).toBe(true)
  })
})
