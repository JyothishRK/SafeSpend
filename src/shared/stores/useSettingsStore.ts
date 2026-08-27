import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { NotificationPrefs, Theme } from '@/types'

interface SettingsState {
  theme: Theme
  currency: string
  notifications: NotificationPrefs
  setTheme: (theme: Theme) => void
  setCurrency: (currency: string) => void
  setNotifications: (patch: Partial<NotificationPrefs>) => void
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      theme: 'system',
      currency: 'INR',
      notifications: {
        enabled: true,
        dailyReminder: true,
        morningDigest: true,
        threshold80: true,
        threshold90: true,
        threshold100: true,
      },
      setTheme: (theme) => set({ theme }),
      setCurrency: (currency) => set({ currency }),
      setNotifications: (patch) =>
        set((s) => ({ notifications: { ...s.notifications, ...patch } })),
    }),
    { name: 'safespend-settings' },
  ),
)

/** Apply theme class to <html>; index.html does the same pre-paint. */
export function applyTheme(theme: Theme) {
  const dark =
    theme === 'dark' ||
    (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
}
