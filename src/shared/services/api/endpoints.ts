/**
 * Typed client for the REST API designed in docs/02-BACKEND-DESIGN.md.
 * Every function throws ApiNotConfiguredError in local mode so callers can
 * surface a friendly message instead of a network failure.
 */
import type { Budget, Category, Expense, NotificationPrefs, OutboxOp, RecurringRule, User } from '@/types'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { api, ApiNotConfiguredError, isApiEnabled } from './client'

function requireApi() {
  if (!isApiEnabled) throw new ApiNotConfiguredError()
}

interface AuthResponse {
  user: User
  accessToken: string
  refreshToken: string
}

export const authApi = {
  async register(input: { name: string; email: string; password: string; timeZone?: string }) {
    requireApi()
    const res = await api.post<{ data: AuthResponse }>('/auth/register', input)
    return res.data.data
  },
  async login(input: { email: string; password: string }) {
    requireApi()
    const res = await api.post<{ data: AuthResponse }>('/auth/login', input)
    return res.data.data
  },
  async logout() {
    if (!isApiEnabled) return
    // Read synchronously, before any await: callers do `void authApi.logout(); auth.logout()`
    // which clears the store on the same tick.
    const { refreshToken } = useAuthStore.getState()
    await api.post('/auth/logout', { refreshToken }).catch(() => {})
  },
  async forgotPassword(email: string) {
    requireApi()
    await api.post('/auth/forgot-password', { email })
  },
  async resetPassword(token: string, password: string) {
    requireApi()
    await api.post('/auth/reset-password', { token, password })
  },
  /** Upgrades a guest to a full account, importing on-device data. */
  async upgradeGuest(input: {
    name: string
    email: string
    password: string
    timeZone?: string
    currency?: string
    snapshot: {
      expenses: Expense[]
      categories: Category[]
      budgets: Budget[]
      recurringRules: RecurringRule[]
    }
  }) {
    requireApi()
    const res = await api.post<{ data: AuthResponse }>('/auth/guest/upgrade', input)
    return res.data.data
  },
}

export interface AccountSession {
  id: string
  deviceName: string | null
  userAgent: string | null
  lastSeenAt: string
  current: boolean
}

export const meApi = {
  async changePassword(currentPassword: string, newPassword: string) {
    requireApi()
    await api.patch('/me/password', { currentPassword, newPassword })
  },
  async sessions() {
    requireApi()
    const res = await api.get<{ data: { sessions: AccountSession[] } }>('/me/sessions')
    return res.data.data.sessions
  },
  async endSession(id: string) {
    requireApi()
    await api.delete(`/me/sessions/${id}`)
  },
  async deleteAccount(password: string) {
    requireApi()
    await api.delete('/me', { data: { password } })
  },
  async update(patch: { name?: string; currency?: string; timeZone?: string; theme?: string }) {
    requireApi()
    const res = await api.patch<{ data: { user: { currency: string; timeZone?: string | null } } }>('/me', patch)
    return res.data.data.user
  },
  async updateNotifications(prefs: NotificationPrefs & { pushSubscription?: unknown }) {
    requireApi()
    await api.put('/me/notifications', prefs)
  },
  async sendTestNotification() {
    requireApi()
    await api.post('/me/notifications/test')
  },
}

export const recurringApi = {
  async create(input: Omit<RecurringRule, 'id' | 'nextRunAt' | 'lastRunAt' | 'active' | 'createdAt' | 'updatedAt'> & { interval?: number }) {
    requireApi()
    const res = await api.post<{ data: { rule: RecurringRule } }>('/recurring', input)
    return res.data.data.rule
  },
  async update(id: string, patch: Partial<Omit<RecurringRule, 'id' | 'nextRunAt' | 'lastRunAt' | 'active' | 'createdAt' | 'updatedAt'>>) {
    requireApi()
    const res = await api.put<{ data: { rule: RecurringRule } }>(`/recurring/${id}`, patch)
    return res.data.data.rule
  },
  async remove(id: string) {
    requireApi()
    await api.delete(`/recurring/${id}`)
  },
}

export type ExportFormat = 'csv' | 'xlsx' | 'pdf'

export const exportApi = {
  async download(format: ExportFormat = 'csv', range?: { from?: string; to?: string }) {
    requireApi()
    const res = await api.get('/export', {
      params: { format, ...range },
      responseType: 'blob',
    })
    return res.data as Blob
  },
}

export const syncApi = {
  /**
   * Replay the offline outbox — creates are idempotent on client UUIDs.
   * `accessToken`, when given, overrides the interceptor's live token so the
   * request still belongs to the account the sync started under, even if the
   * store has since moved on to a different session.
   */
  async pushBatch(operations: OutboxOp[], accessToken?: string) {
    requireApi()
    const res = await api.post<{
      data: { results: { opId: string; ok: boolean; error?: string }[] }
    }>(
      '/expenses/batch',
      { operations },
      accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : undefined,
    )
    return res.data.data.results
  },
  /** Delta pull: all rows (incl. soft-deleted) changed since `since`. */
  async pull(since: string | null, accessToken?: string) {
    requireApi()
    const res = await api.get<{
      data: {
        expenses: (Expense & { deletedAt?: string; thousandths?: number })[]
        categories: (Category & { deletedAt?: string })[]
        budgets: (Budget & { thousandths?: number })[]
        recurringRules?: (RecurringRule & { deletedAt?: string; thousandths?: number })[]
        /** Missing from an older server. */
        settings?: { currency: string } | null
        serverTime: string
      }
    }>('/sync', {
      params: since ? { since } : {},
      ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
    })
    return res.data.data
  },
}
