import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AuthMode, User } from '@/types'

const STORAGE_KEY = 'safespend-auth'

interface AuthState {
  mode: AuthMode
  user: User | null
  /**
   * Persisted (localStorage) so iOS home-screen PWAs survive cold starts: their
   * cookie jar is isolated/evicted, so the httpOnly refresh cookie alone is
   * unreliable. Trade-off: tokens are readable by XSS; the access JWT lasts
   * 14d and the refresh token rotates with reuse detection.
   */
  accessToken: string | null
  /** Opaque rotating refresh token (cookie is the fallback transport) */
  refreshToken: string | null
  /** guest display name (editable in Profile) */
  guestName: string
  /**
   * Account the local `safespend-data` ledger belongs to. Survives logout so a
   * returning user keeps their device data; a *different* id triggers a wipe.
   */
  lastUserId: string | null

  continueAsGuest: () => void
  setSession: (user: User, accessToken: string, refreshToken?: string) => void
  setTokens: (accessToken: string, refreshToken?: string) => void
  setGuestName: (name: string) => void
  bindLastUserId: (userId: string) => void
  clearLastUserId: () => void
  logout: () => void
}

type PersistedAuthState = Pick<
  AuthState,
  'mode' | 'user' | 'accessToken' | 'refreshToken' | 'guestName' | 'lastUserId'
>

/**
 * Auth has no per-field timestamp to merge by, and its session fields change
 * together (sign-in/sign-out/token refresh) — so a storage event from another
 * tab just replaces this tab's session wholesale, keeping every tab in sync.
 */
function handleCrossTabStorage(event: StorageEvent) {
  if (event.key !== STORAGE_KEY || !event.newValue) return
  let incoming: { state?: Partial<PersistedAuthState> } | null = null
  try {
    incoming = JSON.parse(event.newValue)
  } catch {
    return
  }
  const state = incoming?.state
  // A genuine persisted write always carries every field (see partialize below) —
  // a partial object here would mean malformed data, so leave this tab's state alone.
  if (!state || state.mode === undefined || state.lastUserId === undefined) return
  useAuthStore.setState({
    mode: state.mode,
    user: state.user ?? null,
    accessToken: state.accessToken ?? null,
    refreshToken: state.refreshToken ?? null,
    guestName: state.guestName ?? 'Guest',
    lastUserId: state.lastUserId,
  })
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', handleCrossTabStorage)
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set) => ({
      mode: 'anonymous',
      user: null,
      accessToken: null,
      refreshToken: null,
      guestName: 'Guest',
      lastUserId: null,

      continueAsGuest: () => set({ mode: 'guest', user: null, accessToken: null, refreshToken: null }),
      setSession: (user, accessToken, refreshToken) =>
        set({ mode: 'authenticated', user, accessToken, refreshToken: refreshToken ?? null }),
      setTokens: (accessToken, refreshToken) =>
        set((s) => ({ accessToken, refreshToken: refreshToken ?? s.refreshToken })),
      setGuestName: (guestName) => set({ guestName }),
      bindLastUserId: (lastUserId) => set({ lastUserId }),
      clearLastUserId: () => set({ lastUserId: null }),
      // Logging out clears the session only — the ledger stays bound to
      // lastUserId so pending outbox ops survive until that user returns.
      logout: () => set({ mode: 'anonymous', user: null, accessToken: null, refreshToken: null }),
    }),
    {
      name: STORAGE_KEY,
      partialize: (s) => ({
        mode: s.mode,
        user: s.user,
        accessToken: s.accessToken,
        refreshToken: s.refreshToken,
        guestName: s.guestName,
        lastUserId: s.lastUserId,
      }),
    },
  ),
)

export const displayName = (s: Pick<AuthState, 'mode' | 'user' | 'guestName'>) =>
  s.mode === 'authenticated' && s.user ? s.user.name : s.guestName
