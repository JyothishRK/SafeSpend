import { beforeEach, describe, expect, it, vi } from 'vitest'
import { prepareForAccount, startAsGuest } from './identity'
import { pushSettings } from './settings'
import { detectCurrency } from '@/constants/currencies'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'

const update = vi.hoisted(() => vi.fn())
vi.mock('@/shared/services/api/endpoints', () => ({ meApi: { update } }))

const settings = () => useSettingsStore.getState()

/** Read once: a second spy on the method would otherwise call itself. */
const real = Intl.DateTimeFormat.prototype.resolvedOptions

function deviceIn(timeZone: string) {
  vi.spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions').mockImplementation(function (this: Intl.DateTimeFormat) {
    return { ...real.call(this), timeZone }
  })
}

describe('currency and time zone', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    update.mockReset().mockImplementation((patch) => Promise.resolve({ currency: 'INR', timeZone: null, ...patch }))
    deviceIn('America/New_York')
    useAuthStore.setState({ mode: 'authenticated', user: { id: 'u1', name: 'A', email: 'a@b.c' }, lastUserId: 'u1' })
    useSettingsStore.setState({ currency: 'INR', currencyChanged: false, reportedTimeZone: null })
  })

  it('takes the currency from where the device is', () => {
    expect(detectCurrency()).toBe('USD')
    deviceIn('Asia/Calcutta')
    expect(detectCurrency()).toBe('INR')
  })

  it('reports the time zone once, and again after a move', async () => {
    await pushSettings()
    expect(update).toHaveBeenCalledExactlyOnceWith({ timeZone: 'America/New_York' })
    await pushSettings()
    expect(update).toHaveBeenCalledTimes(1)
    deviceIn('Europe/Paris')
    await pushSettings()
    expect(update).toHaveBeenLastCalledWith({ timeZone: 'Europe/Paris' })
  })

  it('tries again when the server did not take the time zone', async () => {
    update.mockResolvedValue({ currency: 'INR' })
    await pushSettings()
    await pushSettings()
    expect(update).toHaveBeenCalledTimes(2)
  })

  it('holds a choice made here until the account has it, then follows the account', async () => {
    settings().setCurrency('EUR')
    settings().adoptCurrency('INR')
    expect(settings().currency).toBe('EUR')
    update.mockRejectedValueOnce(new Error('offline'))
    await expect(pushSettings()).rejects.toThrow()
    expect(settings().currencyChanged).toBe(true)
    await pushSettings()
    expect(update).toHaveBeenLastCalledWith({ currency: 'EUR', timeZone: 'America/New_York' })
    settings().adoptCurrency('GBP') // changed through Claude
    expect(settings().currency).toBe('GBP')
  })

  it('ignores a currency it cannot show', () => {
    settings().adoptCurrency('nope')
    settings().adoptCurrency(undefined)
    expect(settings().currency).toBe('INR')
  })

  it("does not carry one person's choice into another account or a guest", () => {
    settings().setCurrency('EUR')
    prepareForAccount('u1', () => true)
    expect(settings().currency).toBe('EUR')
    prepareForAccount('u2', () => true)
    expect(settings()).toMatchObject({ currency: 'USD', currencyChanged: false })
    settings().setCurrency('EUR')
    startAsGuest(() => true)
    expect(settings()).toMatchObject({ currency: 'USD', currencyChanged: false })
  })

  describe('on a device with nothing saved', () => {
    const start = async (timeZone: string) => {
      deviceIn(timeZone)
      vi.resetModules()
      return (await import('@/shared/stores/useSettingsStore')).useSettingsStore.getState().currency
    }
    beforeEach(() => localStorage.clear())

    it('keeps the detected currency when the device moves', async () => {
      expect(await start('America/New_York')).toBe('USD')
      expect(await start('Europe/London')).toBe('USD')
    })

    it('starts when storage is blocked or full', async () => {
      for (const method of ['getItem', 'setItem'] as const) {
        const spy = vi.spyOn(Storage.prototype, method).mockImplementation(() => {
          throw new DOMException('no', 'QuotaExceededError')
        })
        expect(await start('America/New_York')).toBe('USD')
        spy.mockRestore()
      }
    })

    it('keeps rupees for entries made before currencies were detected, and only for those', async () => {
      const enter = (updatedAt: string) =>
        localStorage.setItem('safespend-data', JSON.stringify({ state: { expenses: [], budgets: { '2026-12': { updatedAt } } }, version: 1 }))
      enter('2026-12-01T10:00:00.000Z')
      expect(await start('America/New_York')).toBe('INR')
      expect(await start('America/New_York')).toBe('INR')
      localStorage.clear()
      enter('2026-12-29T06:00:00.000Z')
      expect(await start('America/New_York')).toBe('USD')
    })
  })

  it('sends on a currency that an earlier version kept to the device', async () => {
    const load = async (currency: string) => {
      localStorage.setItem('safespend-settings', JSON.stringify({ state: { currency }, version: 0 }))
      await useSettingsStore.persist.rehydrate()
      return settings()
    }
    expect(await load('USD')).toMatchObject({ currency: 'USD', currencyChanged: true })
    expect(await load('INR')).toMatchObject({ currency: 'INR', currencyChanged: false })
  })
})
