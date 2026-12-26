import { afterEach, expect, it, vi } from 'vitest'
import { meApi } from '@/shared/services/api/endpoints'
import { pausePush } from './subscribe'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
})

it.each([true, false])('logging out never changes the account settings (this browser subscribed: %s)', async (subscribed) => {
  const put = vi.spyOn(meApi, 'updateNotifications')
  const unsubscribe = vi.fn().mockResolvedValue(true)
  const getSubscription = async () => (subscribed ? { unsubscribe } : null)
  vi.stubGlobal('navigator', { serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription } }) } })
  await pausePush('u1')
  expect(unsubscribe).toHaveBeenCalledTimes(subscribed ? 1 : 0)
  expect(localStorage.getItem('safespend-push-paused')).toBe(subscribed ? 'u1' : null)
  expect(put).not.toHaveBeenCalled()
})
