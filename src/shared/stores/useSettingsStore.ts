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

/** Whether anything was entered on this device before. */
function hasLedger(): boolean {
  try {
    const { state } = JSON.parse(localStorage.getItem('safespend-data') ?? '{}') as { state?: { expenses?: unknown[]; budgets?: object } }
    return Boolean(state?.expenses?.length || Object.keys(state?.budgets ?? {}).length)
  } catch {
    return false
  }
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
      forgetAccount: () => set({ currency: detectCurrency(), currencyChanged: false }),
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

/**
 * Saved at once: a currency that is only detected would change on a trip, and relabel every amount. Before
 * currencies were detected, one that was never saved was the rupee.
 */
if (typeof localStorage !== 'undefined' && localStorage.getItem(STORAGE) === null) {
  useSettingsStore.setState(hasLedger() ? { currency: 'INR' } : {})
}

/** Apply theme class to <html>; index.html does the same pre-paint. */
export function applyTheme(theme: Theme) {
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}
