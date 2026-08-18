import axios, { AxiosError, type InternalAxiosRequestConfig } from 'axios'
import { useAuthStore } from '@/stores/useAuthStore'
import { toast } from '@/stores/useToastStore'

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
  withCredentials: true, // refresh token travels as httpOnly cookie
  timeout: 15000,
})

api.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

let refreshPromise: Promise<string> | null = null

async function refreshAccessToken(): Promise<string> {
  refreshPromise ??= api
    .post<{ data: { accessToken: string } }>('/auth/refresh')
    .then((res) => {
      const token = res.data.data.accessToken
      useAuthStore.getState().setAccessToken(token)
      return token
    })
    .finally(() => {
      refreshPromise = null
    })
  return refreshPromise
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
    } catch {
      toast('Your session expired — please log in again', 'error')
      useAuthStore.getState().logout()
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
    if (!err.response) return "Couldn't reach the server. Check your connection."
  }
  return 'Something went wrong. Please try again.'
}
