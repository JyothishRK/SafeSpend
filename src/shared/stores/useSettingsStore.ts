import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { detectCurrency, isCurrency } from '@/constants/currencies'
import type { NotificationPrefs, Theme } from '@/types'

interface SettingsState {
  theme: Theme
  currency: string
  /** Chosen on this device and not saved to the account yet. */
  currencyChanged: boolean
  /** "<user id> <time zone>" that the account was last told about. */
  reportedTimeZone: string | null
  notifications: NotificationPrefs
  /** categoryId → monthly limit in minor units. Device-only: this store is never synced. */
  categoryBudgets: Record<string, number>
  setTheme: (theme: Theme) => void
  /** The person's own choice. */
  setCurrency: (currency: string) => void
  /** What the account says, unless a choice made here is still on its way there. */
  adoptCurrency: (currency: string | undefined) => void
  /** Another person starts on this device. */
  forgetAccount: () => void
  setNotifications: (patch: Partial<NotificationPrefs>) => void
  /** `null`, 0 or anything non-positive removes the limit. */
  setCategoryBudget: (categoryId: string, amount: number | null) => void
}

const STORAGE = 'safespend-settings'

/** Since then, a new device starts in the currency of its time zone. Before, it was the rupee. */
const DETECTED_SINCE = '2026-12-29T05:35:00.000Z'

/** Whether something on this device was entered while every amount was in rupees. */
function hasOlderEntries(): boolean {
  const { state } = JSON.parse(localStorage.getItem('safespend-data') ?? '{}') as {
    state?: { expenses?: { createdAt: string }[]; budgets?: Record<string, { updatedAt: string }> }
  }
  return [
    ...(state?.expenses ?? []).map((e) => e.createdAt),
    ...Object.values(state?.budgets ?? {}).map((b) => b.updatedAt),
  ].some((at) => at < DETECTED_SINCE)
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'system',
      currency: detectCurrency(),
      currencyChanged: false,
      reportedTimeZone: null,
      notifications: {
        enabled: true,
        dailyReminder: true,
        morningDigest: true,
        threshold80: true,
        threshold90: true,
        threshold100: true,
      },
      categoryBudgets: {},
      setTheme: (theme) => set({ theme }),
      setCurrency: (currency) => set({ currency, currencyChanged: true }),
      adoptCurrency: (currency) =>
        set((s) => (isCurrency(currency) && !s.currencyChanged ? { currency } : {})),
      forgetAccount: () =>
        set({
          currency: detectCurrency(),
          currencyChanged: false,
          reportedTimeZone: null,
          categoryBudgets: {},
        }),
      setNotifications: (patch) =>
        set((s) => ({ notifications: { ...s.notifications, ...patch } })),
      setCategoryBudget: (categoryId, amount) =>
        set((s) => {
          const { [categoryId]: _removed, ...rest } = s.categoryBudgets ?? {}
          return { categoryBudgets: amount && amount > 0 ? { ...rest, [categoryId]: amount } : rest }
        }),
    }),
    {
      name: STORAGE,
      version: 1,
      // v0 kept the currency on the device only, so one chosen there still has to reach the account.
      migrate: (persisted) => {
        const state = persisted as Partial<SettingsState>
        return { ...state, currencyChanged: Boolean(state.currency && state.currency !== 'INR') } as SettingsState
      },
    },
  ),
)

// Saved at once: a currency that is only detected would change on a trip, and relabel every amount.
try {
  if (localStorage.getItem(STORAGE) === null) useSettingsStore.setState(hasOlderEntries() ? { currency: 'INR' } : {})
} catch {
  // Storage is blocked or full. The app still works, and nothing entered would be kept either.
}

/** Apply theme class to <html>; index.html does the same pre-paint. */
export function applyTheme(theme: Theme) {
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}
