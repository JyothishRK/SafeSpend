import { afterEach, describe, expect, it } from 'vitest'
import { useAuthStore } from './useAuthStore'

describe('cross-tab sync', () => {
  afterEach(() => {
    useAuthStore.setState({
      mode: 'anonymous',
      user: null,
      accessToken: null,
      refreshToken: null,
      guestName: 'Guest',
      lastUserId: null,
    })
  })

  it('reflects a sign-out from another tab', () => {
    useAuthStore.getState().setSession({ id: 'u1', name: 'Ada', email: 'ada@example.com' }, 'access-token', 'refresh-token')
    useAuthStore.getState().bindLastUserId('u1')

    window.dispatchEvent(
      new StorageEvent('storage', {
        key: 'safespend-auth',
        newValue: JSON.stringify({
          state: {
            mode: 'anonymous',
            user: null,
            accessToken: null,
            refreshToken: null,
            guestName: 'Guest',
            lastUserId: 'u1',
          },
          version: 0,
        }),
      }),
    )

    const state = useAuthStore.getState()
    expect(state.mode).toBe('anonymous')
    expect(state.user).toBeNull()
    expect(state.accessToken).toBeNull()
    expect(state.lastUserId).toBe('u1')
  })

  it('ignores a storage event for an unrelated key', () => {
    useAuthStore.getState().setSession({ id: 'u1', name: 'Ada', email: 'ada@example.com' }, 'access-token')
    const before = useAuthStore.getState()

    window.dispatchEvent(new StorageEvent('storage', { key: 'safespend-data', newValue: '{}' }))

    expect(useAuthStore.getState()).toBe(before)
  })
})
