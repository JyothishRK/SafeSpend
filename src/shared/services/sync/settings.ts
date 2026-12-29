import { deviceTimeZone } from '@/constants/currencies'
import { meApi } from '@/shared/services/api/endpoints'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'

/**
 * Tells the account a currency chosen on this device, and the device's time zone when it is new. The zone is
 * sent once and not on each sync, so that one set through Claude holds until this device moves.
 */
export async function pushSettings(): Promise<void> {
  const { user } = useAuthStore.getState()
  if (!user) return
  const { currency, currencyChanged, reportedTimeZone } = useSettingsStore.getState()
  const timeZone = deviceTimeZone()
  const report = `${user.id} ${timeZone}`
  const patch = {
    ...(currencyChanged && { currency }),
    ...(timeZone && reportedTimeZone !== report && { timeZone }),
  }
  if (Object.keys(patch).length === 0) return
  const saved = await meApi.update(patch)
  // Checked against the answer: an older server ignores what it does not know, and another choice may have been made since.
  useSettingsStore.setState((s) => ({
    currencyChanged: s.currencyChanged && saved.currency !== s.currency,
    ...(patch.timeZone && saved.timeZone === patch.timeZone && { reportedTimeZone: report }),
  }))
}
