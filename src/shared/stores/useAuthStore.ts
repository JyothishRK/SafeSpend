import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AuthMode, User } from '@/types'

interface AuthState {
  mode: AuthMode
  user: User | null
  /** JWT access token — memory only, never persisted */
  accessToken: string | null
  /** guest display name (editable in Profile) */
  guestName: string
  /**
   * Account the local `safespend-data` ledger belongs to. Survives logout so a
   * returning user keeps their device data; a *different* id triggers a wipe.
   */
  lastUserId: string | null

  continueAsGuest: () => void
  setSession: (user: User, accessToken: string) => void
  setAccessToken: (token: string | null) => void
  setGuestName: (name: string) => void
  bindLastUserId: (userId: string) => void
  clearLastUserId: () => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      mode: 'anonymous',
      user: null,
      accessToken: null,
      guestName: 'Guest',
      lastUserId: null,

      continueAsGuest: () => set({ mode: 'guest', user: null, accessToken: null }),
      setSession: (user, accessToken) => set({ mode: 'authenticated', user, accessToken }),
      setAccessToken: (accessToken) => set({ accessToken }),
      setGuestName: (guestName) => set({ guestName }),
      bindLastUserId: (lastUserId) => set({ lastUserId }),
      clearLastUserId: () => set({ lastUserId: null }),
      // Logging out clears the session only — the ledger stays bound to
      // lastUserId so pending outbox ops survive until that user returns.
      logout: () => set({ mode: 'anonymous', user: null, accessToken: null }),
    }),
    {
      name: 'safespend-auth',
      partialize: (s) => ({
        mode: s.mode,
        user: s.user,
        guestName: s.guestName,
        lastUserId: s.lastUserId,
      }),
    },
  ),
)

export const displayName = (s: Pick<AuthState, 'mode' | 'user' | 'guestName'>) =>
  s.mode === 'authenticated' && s.user ? s.user.name : s.guestName
