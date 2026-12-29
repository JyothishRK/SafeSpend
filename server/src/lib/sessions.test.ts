import { beforeEach, expect, it, vi } from 'vitest'

const count = vi.hoisted(() => vi.fn())
vi.mock('./prisma.js', () => ({ prisma: { refreshToken: { count } } }))
const { forgetSessions, isSessionLive } = await import('./sessions.js')

beforeEach(() => {
  forgetSessions()
  count.mockReset()
})

it('asks the database once while a session is trusted', async () => {
  count.mockResolvedValue(1)
  expect(await isSessionLive('u', 'a')).toBe(true)
  expect(await isSessionLive('u', 'a')).toBe(true)
  expect(count).toHaveBeenCalledTimes(1)
})

it('does not trust a session that was signed out while it was being checked', async () => {
  let answer = (_: number) => {}
  count.mockReturnValueOnce(new Promise<number>((resolve) => (answer = resolve)))
  const checking = isSessionLive('u', 'a')
  forgetSessions()
  answer(1) // read just before the sign-out
  await checking
  count.mockResolvedValue(0)
  expect(await isSessionLive('u', 'a')).toBe(false)
})
