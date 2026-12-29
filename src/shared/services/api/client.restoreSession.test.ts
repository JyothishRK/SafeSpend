import { AxiosError } from 'axios'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const toast = vi.fn()

vi.mock('@/shared/stores/useToastStore', () => ({
  toast: (...args: unknown[]) => toast(...args),
}))

const fakeJwt = (expSec: number) =>
  `h.${btoa(JSON.stringify({ exp: expSec })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}.s`
const inFuture = () => Math.floor(Date.now() / 1000) + 900
const authedUser = { id: 'u1', name: 'Ada', email: 'a@b.com' }

describe('restoreSession', () => {
  beforeEach(() => {
    vi.resetModules()
    vi.unstubAllEnvs()
    toast.mockClear()
    localStorage.clear()
  })

  afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllEnvs()
  })

  it('returns false when API is disabled', async () => {
    const { restoreSession } = await import('./client')
    expect(await restoreSession()).toBe(false)
  })

  it('returns false for guest mode without calling refresh', async () => {
    vi.stubEnv('VITE_API_URL', 'http://localhost:4000')
    const { useAuthStore } = await import('@/shared/stores/useAuthStore')
    await useAuthStore.persist.rehydrate()
    useAuthStore.setState({ mode: 'guest', user: null, accessToken: null })

    const { restoreSession, api } = await import('./client')
    const post = vi.spyOn(api, 'post')

    expect(await restoreSession()).toBe(false)
    expect(post).not.toHaveBeenCalled()
  })

  it('returns true when an unexpired accessToken is already set', async () => {
    vi.stubEnv('VITE_API_URL', 'http://localhost:4000')
    const { useAuthStore } = await import('@/shared/stores/useAuthStore')
    await useAuthStore.persist.rehydrate()
    const token = fakeJwt(inFuture())
    useAuthStore.setState({
      mode: 'authenticated',
      user: { id: 'u1', name: 'Ada', email: 'a@b.com' },
      accessToken: token,
    })

    const { restoreSession, api } = await import('./client')
    const post = vi.spyOn(api, 'post')

    expect(await restoreSession()).toBe(true)
    expect(post).not.toHaveBeenCalled()
    expect(useAuthStore.getState().accessToken).toBe(token)
  })

  it('restores a persisted unexpired token after rehydrate with no network call', async () => {
    vi.stubEnv('VITE_API_URL', 'http://localhost:4000')
    const token = fakeJwt(inFuture())
    localStorage.setItem(
      'safespend-auth',
      JSON.stringify({
        state: { mode: 'authenticated', user: authedUser, accessToken: token, refreshToken: 'r1' },
        version: 0,
      }),
    )
    const { useAuthStore } = await import('@/shared/stores/useAuthStore')
    await useAuthStore.persist.rehydrate()
    const { restoreSession, api } = await import('./client')
    const post = vi.spyOn(api, 'post')

    expect(await restoreSession()).toBe(true)
    expect(post).not.toHaveBeenCalled()
    expect(useAuthStore.getState().accessToken).toBe(token)
  })

  it('refreshes when the persisted token is expired', async () => {
    vi.stubEnv('VITE_API_URL', 'http://localhost:4000')
    localStorage.setItem(
      'safespend-auth',
      JSON.stringify({
        state: {
          mode: 'authenticated',
          user: authedUser,
          accessToken: fakeJwt(Math.floor(Date.now() / 1000) - 10),
          refreshToken: 'r1',
        },
        version: 0,
      }),
    )
    const { useAuthStore } = await import('@/shared/stores/useAuthStore')
    await useAuthStore.persist.rehydrate()
    const { restoreSession, api } = await import('./client')
    const post = vi.spyOn(api, 'post').mockResolvedValue({
      data: { data: { accessToken: 'a2', refreshToken: 'r2' } },
    } as never)

    expect(await restoreSession()).toBe(true)
    expect(post).toHaveBeenCalledTimes(1)
    expect(post).toHaveBeenCalledWith('/auth/refresh', { refreshToken: 'r1' })
    expect(useAuthStore.getState().refreshToken).toBe('r2')
  })

  it('refreshes and returns true when authenticated with no accessToken', async () => {
    vi.stubEnv('VITE_API_URL', 'http://localhost:4000')
    const { useAuthStore } = await import('@/shared/stores/useAuthStore')
    await useAuthStore.persist.rehydrate()
    useAuthStore.setState({
      mode: 'authenticated',
      user: { id: 'u1', name: 'Ada', email: 'a@b.com' },
      accessToken: null,
      refreshToken: 'r1',
    })

    const { restoreSession, api } = await import('./client')
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { data: { accessToken: 'fresh-token', refreshToken: 'r2' } },
    } as never)

    expect(await restoreSession()).toBe(true)
    expect(api.post).toHaveBeenCalledWith('/auth/refresh', { refreshToken: 'r1' })
    expect(useAuthStore.getState().accessToken).toBe('fresh-token')
    expect(useAuthStore.getState().refreshToken).toBe('r2')
    expect(useAuthStore.getState().mode).toBe('authenticated')
    expect(toast).not.toHaveBeenCalled()
  })

  it('logs out (without wiping ledger) when refresh fails', async () => {
    vi.stubEnv('VITE_API_URL', 'http://localhost:4000')
    const { useAuthStore } = await import('@/shared/stores/useAuthStore')
    const { useDataStore } = await import('@/shared/stores/useDataStore')
    await useAuthStore.persist.rehydrate()
    useAuthStore.setState({
      mode: 'authenticated',
      user: { id: 'u1', name: 'Ada', email: 'a@b.com' },
      accessToken: null,
      lastUserId: 'u1',
    })
    useDataStore.setState({
      expenses: [
        {
          id: 'e1',
          amount: 100,
          title: 'Coffee',
          categoryId: 'c1',
          occurredAt: new Date().toISOString(),
          paymentMethod: 'cash',
          isRecurring: false,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      ],
    })

    const { restoreSession, api } = await import('./client')
    vi.spyOn(api, 'post').mockRejectedValue(
      new AxiosError('nope', 'ERR_BAD_REQUEST', undefined, undefined, {
        status: 401,
      } as never),
    )

    expect(await restoreSession()).toBe(false)
    expect(useAuthStore.getState().mode).toBe('anonymous')
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().lastUserId).toBe('u1')
    expect(useDataStore.getState().expenses).toHaveLength(1)
    expect(toast).toHaveBeenCalledWith('Your session expired — please log in again', 'error')
  })

  it.each([
    ['network error', new AxiosError('down', 'ERR_NETWORK')],
    [
      '500',
      new AxiosError('boom', 'ERR_BAD_RESPONSE', undefined, undefined, { status: 500 } as never),
    ],
  ])('stays authenticated on %s during refresh', async (_name, err) => {
    vi.stubEnv('VITE_API_URL', 'http://localhost:4000')
    const { useAuthStore } = await import('@/shared/stores/useAuthStore')
    await useAuthStore.persist.rehydrate()
    useAuthStore.setState({
      mode: 'authenticated',
      user: authedUser,
      accessToken: null,
      refreshToken: 'r1',
    })
    const { restoreSession, api } = await import('./client')
    vi.spyOn(api, 'post').mockRejectedValue(err)

    expect(await restoreSession()).toBe(true)
    expect(useAuthStore.getState().mode).toBe('authenticated')
    expect(toast).not.toHaveBeenCalled()
  })
})
