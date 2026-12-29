export type PaymentMethod = 'cash' | 'upi' | 'card' | 'netbanking' | 'wallet' | 'other'

export type CategoryColor =
  | 'orange'
  | 'blue'
  | 'purple'
  | 'pink'
  | 'red'
  | 'amber'
  | 'teal'
  | 'indigo'
  | 'lime'
  | 'cyan'
  | 'rose'
  | 'slate'

/** All money values are integer minor units (paise) to avoid float drift. */
export interface Expense {
  id: string
  amount: number
  title: string
  note?: string
  categoryId: string
  /** ISO datetime the expense happened (user-chosen, never in the future) */
  occurredAt: string
  paymentMethod: PaymentMethod
  merchant?: string
  location?: string
  isRecurring: boolean
  recurringRuleId?: string
  createdAt: string
  updatedAt: string
}

export interface Category {
  id: string
  name: string
  /** key into ICON_MAP (curated Lucide set) */
  icon: string
  color: CategoryColor
  isDefault: boolean
  sortOrder: number
}

/** One budget per calendar month, keyed "yyyy-MM". */
export interface Budget {
  month: string
  amount: number
  updatedAt: string
}

export interface User {
  id: string
  name: string
  email: string
  currency?: string
}

export type AuthMode = 'anonymous' | 'guest' | 'authenticated'

export type Theme = 'system' | 'light' | 'dark'

export interface NotificationPrefs {
  enabled: boolean
  dailyReminder: boolean
  morningDigest: boolean
  threshold80: boolean
  threshold90: boolean
  threshold100: boolean
  pushSubscription?: unknown
}

/** Offline sync outbox operation (replayed against the API when online). */
export interface OutboxOp {
  opId: string
  entity: 'expense' | 'category' | 'budget' | 'recurringRule'
  op: 'create' | 'update' | 'delete'
  payload: unknown
  ts: string
  /** Parked ops are poison — skipped by the drain until retried from Profile. */
  status?: 'pending' | 'parked'
  /** Server reason an op was parked, surfaced in Profile → Sync issues. */
  error?: string
}

export type RecurringFrequency = 'daily' | 'weekly' | 'monthly'

export interface RecurringRule {
  id: string
  amount: number
  title: string
  note?: string
  categoryId: string
  paymentMethod: PaymentMethod
  merchant?: string
  frequency: RecurringFrequency
  interval: number
  dayOfWeek?: number
  dayOfMonth?: number
  nextRunAt: string
  lastRunAt?: string
  active: boolean
  createdAt: string
  updatedAt: string
}
