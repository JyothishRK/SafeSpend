import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { checkMaintenance, isMaintenance } from '@/shared/services/maintenance'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { toast } from '@/shared/stores/useToastStore'

/**
 * Cold-boot detection: Render free-tier servers can take ~26-28s to wake up.
 * If a request is still pending after WAKE_THRESHOLD_MS, flip a shared flag
 * so the UI can explain the delay instead of looking stuck. Module-level
 * pub/sub mirrors the useSyncExternalStore pattern in useOnlineStatus.ts.
 */
const WAKE_THRESHOLD_MS = 4500
let isWaking = false
const wakeListeners = new Set<() => void>()

function setWaking(value: boolean) {
  if (isWaking === value) return
  isWaking = value
  wakeListeners.forEach((listener) => listener())
}

export function subscribeServerWaking(cb: () => void): () => void {
  wakeListeners.add(cb)
  return () => wakeListeners.delete(cb)
}

export function getServerWakingSnapshot(): boolean {
  return isWaking
}

type WakeTimerConfig = InternalAxiosRequestConfig & { _wakeTimer?: ReturnType<typeof setTimeout> }

function clearWakeTimer(config: WakeTimerConfig | undefined) {
  if (config?._wakeTimer) clearTimeout(config._wakeTimer)
  setWaking(false)
}

export const API_URL = import.meta.env.VITE_API_URL as string | undefined

/**
 * Remote mode activates when VITE_API_URL is set. Without it the app runs
 * fully local (guest-first) — see docs/03 §4. No UI code branches on this.
 */
export const isApiEnabled = Boolean(API_URL)

export class ApiNotConfiguredError extends Error {
  constructor() {
    super('No server is connected yet — you can use the app as a guest.')
    this.name = 'ApiNotConfiguredError'
  }
}

export const api = axios.create({
  baseURL: API_URL ? `${API_URL}/api/v1` : '/api/v1',
  withCredentials: true, // refresh cookie is the fallback; the token is also sent in the body
  timeout: 35000, // Render cold boots can take ~26-28s; give them room to succeed
})

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken
  if (token) config.headers.Authorization = `Bearer ${token}`
  ;(config as WakeTimerConfig)._wakeTimer = setTimeout(() => setWaking(true), WAKE_THRESHOLD_MS)
  return config
})

// Runs before the refresh-token interceptor below so the waking flag clears
// on every response, regardless of how 401s are handled.
api.interceptors.response.use(
  (response) => {
    clearWakeTimer(response.config as WakeTimerConfig)
    return response
  },
  (error: AxiosError) => {
    clearWakeTimer(error.config as WakeTimerConfig | undefined)
    if (!error.response || error.response.status >= 500) void checkMaintenance()
    return Promise.reject(error)
  }
)

let refreshPromise: Promise<string> | null = null

async function refreshAccessToken(): Promise<string> {
  refreshPromise ??= api
    .post<{ data: { accessToken: string; refreshToken: string } }>('/auth/refresh', {
      refreshToken: useAuthStore.getState().refreshToken,
    })
    .then((res) => {
      const d = res.data.data
      useAuthStore.getState().setTokens(d.accessToken, d.refreshToken)
      return d.accessToken
    })
    .finally(() => {
      refreshPromise = null
    })
  return refreshPromise
}

/** Wait until zustand persist has rehydrated mode/user from localStorage. */
function waitForAuthHydration(): Promise<void> {
  if (useAuthStore.persist.hasHydrated()) return Promise.resolve()
  return new Promise((resolve) => {
    const unsub = useAuthStore.persist.onFinishHydration(() => {
      unsub()
      resolve()
    })
  })
}

/** True when the JWT's `exp` is more than `skewMs` in the future. */
function isJwtUnexpired(token: string, skewMs = 60_000): boolean {
  try {
    const b64 = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')
    const { exp } = JSON.parse(atob(b64)) as { exp?: number }
    return typeof exp === 'number' && exp * 1000 - Date.now() > skewMs
  } catch {
    return false
  }
}

/** The server answered and rejected our credentials (vs. network/5xx trouble). */
function isAuthRejection(e: unknown): boolean {
  const status = axios.isAxiosError(e) ? e.response?.status : undefined
  return status === 401 || status === 403
}

/**
 * Cold-boot session restore. Access + refresh tokens are persisted, so an
 * unexpired access JWT restores with no network call. Otherwise exchange the
 * refresh token (body, cookie fallback) for new tokens. Only an explicit
 * 401/403 logs out; offline/5xx keeps the session so a flaky launch (common
 * on iOS home-screen apps) doesn't sign the user out.
 * Reuses `refreshAccessToken` so it shares the interceptor's refresh race.
 */
export async function restoreSession(): Promise<boolean> {
  if (!isApiEnabled) return false
  await waitForAuthHydration()
  const { mode, accessToken } = useAuthStore.getState()
  if (mode !== 'authenticated') return false
  if (accessToken && isJwtUnexpired(accessToken)) return true
  try {
    await refreshAccessToken()
    return true
  } catch (e) {
    if (!isAuthRejection(e)) return true
    toast('Your session expired — please log in again', 'error')
    // Logout clears session only — local ledger stays (no-wipe-on-logout).
    useAuthStore.getState().logout()
    return false
  }
}

api.interceptors.response.use(undefined, async (error: AxiosError) => {
  const config = error.config as (InternalAxiosRequestConfig & { _retried?: boolean }) | undefined
  const { mode } = useAuthStore.getState()
  const isAuthRoute = config?.url?.startsWith('/auth/')
  if (
    error.response?.status === 401 &&
    config &&
    !config._retried &&
    !isAuthRoute &&
    mode === 'authenticated'
  ) {
    config._retried = true
    try {
      await refreshAccessToken()
      return api.request(config)
    } catch (refreshErr) {
      if (isAuthRejection(refreshErr)) {
        toast('Your session expired — please log in again', 'error')
        useAuthStore.getState().logout()
      }
    }
  }
  return Promise.reject(error)
})

/** Extract a human-readable message from an API error response. */
export function apiErrorMessage(err: unknown): string {
  if (err instanceof ApiNotConfiguredError) return err.message
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: { message?: string } } | undefined
    if (data?.error?.message) return data.error.message
    if (isMaintenance()) return 'SafeSpend is down for maintenance. Please try again in a few minutes.'
    if (!err.response) return "Couldn't reach the server. Check your connection."
  }
  return 'Something went wrong. Please try again.'
}
