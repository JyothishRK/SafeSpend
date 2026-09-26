import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const toast = vi.fn()

vi.mock('@/shared/stores/useToastStore', () => ({
  toast: (...args: unknown[]) => toast(...args),
}))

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

  it('returns true when accessToken is already set', async () => {
    vi.stubEnv('VITE_API_URL', 'http://localhost:4000')
    const { useAuthStore } = await import('@/shared/stores/useAuthStore')
    await useAuthStore.persist.rehydrate()
    useAuthStore.setState({
      mode: 'authenticated',
      user: { id: 'u1', name: 'Ada', email: 'a@b.com' },
      accessToken: 'existing-token',
    })

    const { restoreSession, api } = await import('./client')
    const post = vi.spyOn(api, 'post')

    expect(await restoreSession()).toBe(true)
    expect(post).not.toHaveBeenCalled()
    expect(useAuthStore.getState().accessToken).toBe('existing-token')
  })

  it('refreshes and returns true when authenticated with no accessToken', async () => {
    vi.stubEnv('VITE_API_URL', 'http://localhost:4000')
    const { useAuthStore } = await import('@/shared/stores/useAuthStore')
    await useAuthStore.persist.rehydrate()
    useAuthStore.setState({
      mode: 'authenticated',
      user: { id: 'u1', name: 'Ada', email: 'a@b.com' },
      accessToken: null,
    })

    const { restoreSession, api } = await import('./client')
    vi.spyOn(api, 'post').mockResolvedValue({
      data: { data: { accessToken: 'fresh-token' } },
    } as never)

    expect(await restoreSession()).toBe(true)
    expect(api.post).toHaveBeenCalledWith('/auth/refresh')
    expect(useAuthStore.getState().accessToken).toBe('fresh-token')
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
    vi.spyOn(api, 'post').mockRejectedValue(new Error('401'))

    expect(await restoreSession()).toBe(false)
    expect(useAuthStore.getState().mode).toBe('anonymous')
    expect(useAuthStore.getState().accessToken).toBeNull()
    expect(useAuthStore.getState().lastUserId).toBe('u1')
    expect(useDataStore.getState().expenses).toHaveLength(1)
    expect(toast).toHaveBeenCalledWith('Your session expired — please log in again', 'error')
  })
})
