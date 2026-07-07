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

  continueAsGuest: () => void
  setSession: (user: User, accessToken: string) => void
  setAccessToken: (token: string | null) => void
  setGuestName: (name: string) => void
  logout: () => void
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      mode: 'anonymous',
      user: null,
      accessToken: null,
      guestName: 'Guest',

      continueAsGuest: () => set({ mode: 'guest', user: null, accessToken: null }),
      setSession: (user, accessToken) => set({ mode: 'authenticated', user, accessToken }),
      setAccessToken: (accessToken) => set({ accessToken }),
      setGuestName: (guestName) => set({ guestName }),
      logout: () => set({ mode: 'anonymous', user: null, accessToken: null }),
    }),
    {
      name: 'safespend-auth',
      partialize: (s) => ({ mode: s.mode, user: s.user, guestName: s.guestName }),
    },
  ),
)

export const displayName = (s: Pick<AuthState, 'mode' | 'user' | 'guestName'>) =>
  s.mode === 'authenticated' && s.user ? s.user.name : s.guestName
