import { create } from 'zustand'
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware'
import { endOfDay, startOfDay } from 'date-fns'
import { DEFAULT_CATEGORIES, FALLBACK_CATEGORY_ID } from '@/constants/categories'
import type { Budget, Category, Expense, OutboxOp, RecurringFrequency, RecurringRule } from '@/types'
import { initialNextRun } from '@/shared/lib/recurring'
import { fromWire } from '@/shared/lib/amount'
import { scheduleSync } from '@/shared/services/sync/outbox'
import { toast } from '@/shared/stores/useToastStore'

export type ExpenseInput = Omit<Expense, 'id' | 'createdAt' | 'updatedAt'>
export type CategoryInput = Omit<Category, 'id' | 'isDefault' | 'sortOrder'>

/** Rows as returned by GET /sync — soft-deleted rows carry deletedAt. */
export interface RemoteSnapshot {
  expenses: (Expense & { deletedAt?: string | null; thousandths?: number })[]
  categories: (Category & { deletedAt?: string | null })[]
  budgets: (Budget & { thousandths?: number })[]
  recurringRules?: (RecurringRule & { deletedAt?: string | null; thousandths?: number })[]
  serverTime: string
}

interface DataState {
  expenses: Expense[]
  categories: Category[]
  /** keyed "yyyy-MM" */
  budgets: Record<string, Budget>
  recurringRules: RecurringRule[]
  /** offline sync queue — drained by services/sync when API mode is active */
  outbox: OutboxOp[]
  /** serverTime of the last successful pull (delta-sync watermark) */
  lastSyncAt: string | null

  addExpense: (input: ExpenseInput) => Expense
  addExpenses: (inputs: ExpenseInput[]) => Expense[]
  updateExpense: (id: string, patch: Partial<ExpenseInput>) => void
  deleteExpense: (id: string) => void
  addCategory: (input: CategoryInput) => Category
  updateCategory: (id: string, patch: Partial<CategoryInput>) => void
  deleteCategory: (id: string) => void
  setBudget: (month: string, amount: number) => void
  addRecurringRule: (input: {
    amount: number
    title: string
    note?: string
    categoryId: string
    paymentMethod: Expense['paymentMethod']
    merchant?: string
    frequency: RecurringFrequency
    interval?: number
  }) => RecurringRule
  updateRecurringRule: (
    id: string,
    patch: Partial<{
      amount: number
      title: string
      note?: string
      categoryId: string
      paymentMethod: Expense['paymentMethod']
      merchant?: string
      frequency: RecurringFrequency
      interval: number
    }>,
  ) => void
  deleteRecurringRule: (id: string) => void
  clearOutbox: (opIds: string[]) => void
  /** Hold back ops the server rejected as invalid so they stop blocking the queue. */
  parkOutbox: (opIds: string[], error?: string) => void
  /** Put a parked op back in the queue (Profile → Sync issues). */
  retryParked: (opId: string) => void
  /** Drop a parked op for good — its local row stays as-is. */
  dismissParked: (opId: string) => void
  /** Drop the entire outbox — used after guest upgrade bulk-imports data. */
  flushOutbox: () => void
  mergeRemote: (remote: RemoteSnapshot) => void
  resetAll: () => void
}

const uuid = () => crypto.randomUUID()
const nowIso = () => new Date().toISOString()

/**
 * v0 outbox ops predate `status` — they were all queued, never parked.
 * v2: the server now stamps sync watermarks with `syncedAt` instead of `updatedAt` (see /sync), so an
 * install that already synced past some row's old `updatedAt` watermark would otherwise never see it.
 * Clearing `lastSyncAt` forces exactly one full pull on upgrade to pick up anything missed this way.
 */
export function migrateDataStore(persisted: unknown, version: number): DataState {
  const state = persisted as Partial<DataState>
  return {
    ...state,
    outbox: (state.outbox ?? []).map((o) => ({ ...o, status: o.status ?? 'pending' })),
    lastSyncAt: version < 2 ? null : (state.lastSyncAt ?? null),
  } as DataState
}

function op(entity: OutboxOp['entity'], kind: OutboxOp['op'], payload: unknown): OutboxOp {
  return { opId: uuid(), entity, op: kind, payload, ts: nowIso(), status: 'pending' }
}

/** The form saves today's expense along with a new rule, so such a rule never starts today, not even before 9:00. */
const endOfToday = () => endOfDay(new Date())

const STORAGE_KEY = 'safespend-data'

/**
 * localStorage.setItem throws (QuotaExceededError) once a guest's device storage
 * fills up, usually after a large import — swallow it and tell the user, rather
 * than letting the write vanish silently.
 */
const localStorageWithQuotaWarning: StateStorage = {
  getItem: (name) => localStorage.getItem(name),
  setItem: (name, value) => {
    try {
      localStorage.setItem(name, value)
    } catch {
      toast(
        "Your browser's storage is full, so your latest changes couldn't be saved. Free up space or back up your data.",
        'error',
      )
    }
  },
  removeItem: (name) => localStorage.removeItem(name),
}

/** Keep whichever side last touched each row, keyed by id, so neither tab's work is lost. */
function mergeByUpdatedAt<T extends { id: string; updatedAt: string }>(local: T[], incoming: T[]): T[] {
  const byId = new Map(local.map((item) => [item.id, item]))
  for (const item of incoming) {
    const existing = byId.get(item.id)
    if (!existing || item.updatedAt > existing.updatedAt) byId.set(item.id, item)
  }
  return [...byId.values()]
}

/** Categories carry no updatedAt — union the two lists, keeping this tab's copy on a clash. */
function mergeCategories(local: Category[], incoming: Category[]): Category[] {
  const byId = new Map(incoming.map((c) => [c.id, c]))
  for (const c of local) byId.set(c.id, c)
  return [...byId.values()]
}

function mergeBudgets(local: DataState['budgets'], incoming: DataState['budgets']): DataState['budgets'] {
  const merged = { ...local }
  for (const [month, budget] of Object.entries(incoming ?? {})) {
    const existing = merged[month]
    if (!existing || budget.updatedAt > existing.updatedAt) merged[month] = budget
  }
  return merged
}

/**
 * Two open tabs (or a tab and an installed app) each persist their own
 * in-memory copy independently, so the last one to write wins and silently
 * drops whatever the other tab added. React to the storage event other tabs
 * fire on write and merge their data into ours instead of ignoring it.
 */
function handleCrossTabStorage(event: StorageEvent) {
  if (event.key !== STORAGE_KEY || !event.newValue) return
  let incoming: { state?: Partial<DataState> } | null = null
  try {
    incoming = JSON.parse(event.newValue)
  } catch {
    return
  }
  const state = incoming?.state
  if (!state) return
  useDataStore.setState((s) => ({
    expenses: mergeByUpdatedAt(s.expenses, state.expenses ?? []),
    categories: mergeCategories(s.categories, state.categories ?? []),
    recurringRules: mergeByUpdatedAt(s.recurringRules, state.recurringRules ?? []),
    budgets: mergeBudgets(s.budgets, state.budgets ?? {}),
  }))
}

if (typeof window !== 'undefined') {
  window.addEventListener('storage', handleCrossTabStorage)
}

export const useDataStore = create<DataState>()(
  persist(
    (set) => ({
      expenses: [],
      categories: DEFAULT_CATEGORIES,
      budgets: {},
      recurringRules: [],
      outbox: [],
      lastSyncAt: null,

      addExpense: (input) => {
        const expense: Expense = { ...input, id: uuid(), createdAt: nowIso(), updatedAt: nowIso() }
        set((s) => ({
          expenses: [expense, ...s.expenses],
          outbox: [...s.outbox, op('expense', 'create', expense)],
        }))
        scheduleSync()
        return expense
      },

      addExpenses: (inputs) => {
        if (inputs.length === 0) return []
        const created: Expense[] = inputs.map((input) => ({
          ...input,
          id: uuid(),
          createdAt: nowIso(),
          updatedAt: nowIso(),
        }))
        set((s) => ({
          expenses: [...created, ...s.expenses],
          outbox: [...s.outbox, ...created.map((e) => op('expense', 'create', e))],
        }))
        scheduleSync()
        return created
      },

      updateExpense: (id, patch) => {
        set((s) => {
          const expenses = s.expenses.map((e) =>
            e.id === id ? { ...e, ...patch, updatedAt: nowIso() } : e,
          )
          const updated = expenses.find((e) => e.id === id)
          return {
            expenses,
            outbox: updated ? [...s.outbox, op('expense', 'update', updated)] : s.outbox,
          }
        })
        scheduleSync()
      },

      deleteExpense: (id) => {
        set((s) => ({
          expenses: s.expenses.filter((e) => e.id !== id),
          outbox: [...s.outbox, op('expense', 'delete', { id })],
        }))
        scheduleSync()
      },

      addCategory: (input) => {
        let category!: Category
        set((s) => {
          const maxOrder = s.categories.reduce((max, c) => Math.max(max, c.sortOrder), -1)
          category = {
            ...input,
            id: uuid(),
            isDefault: false,
            sortOrder: maxOrder + 1,
          }
          return {
            categories: [...s.categories, category],
            outbox: [...s.outbox, op('category', 'create', category)],
          }
        })
        scheduleSync()
        return category
      },

      updateCategory: (id, patch) => {
        set((s) => ({
          categories: s.categories.map((c) => (c.id === id ? { ...c, ...patch } : c)),
          outbox: [...s.outbox, op('category', 'update', { id, ...patch })],
        }))
        scheduleSync()
      },

      // Deleting reassigns that category's expenses and recurring rules to "Others" (recreated if missing)
      deleteCategory: (id) => {
        set((s) => {
          if (id === FALLBACK_CATEGORY_ID) return s
          let categories = s.categories.filter((c) => c.id !== id)
          if (!categories.some((c) => c.id === FALLBACK_CATEGORY_ID)) {
            categories = [...categories, DEFAULT_CATEGORIES.find((c) => c.id === FALLBACK_CATEGORY_ID)!]
          }
          return {
            categories,
            expenses: s.expenses.map((e) =>
              e.categoryId === id ? { ...e, categoryId: FALLBACK_CATEGORY_ID, updatedAt: nowIso() } : e,
            ),
            recurringRules: s.recurringRules.map((r) =>
              r.categoryId === id ? { ...r, categoryId: FALLBACK_CATEGORY_ID, updatedAt: nowIso() } : r,
            ),
            outbox: [...s.outbox, op('category', 'delete', { id })],
          }
        })
        scheduleSync()
      },

      setBudget: (month, amount) => {
        set((s) => ({
          budgets: { ...s.budgets, [month]: { month, amount, updatedAt: nowIso() } },
          outbox: [...s.outbox, op('budget', 'update', { month, amount })],
        }))
        scheduleSync()
      },

      addRecurringRule: (input) => {
        const interval = input.interval ?? 1
        const rule: RecurringRule = {
          id: uuid(),
          amount: input.amount,
          title: input.title,
          note: input.note,
          categoryId: input.categoryId,
          paymentMethod: input.paymentMethod,
          merchant: input.merchant,
          frequency: input.frequency,
          interval,
          // Said outright: worked out from the first date, the 31st would become the 28th in February.
          dayOfMonth: input.frequency === 'monthly' ? new Date().getDate() : undefined,
          nextRunAt: initialNextRun(input.frequency, interval, null, null, endOfToday()).toISOString(),
          active: true,
          createdAt: nowIso(),
          updatedAt: nowIso(),
        }
        set((s) => ({
          recurringRules: [...s.recurringRules, rule],
          outbox: [...s.outbox, op('recurringRule', 'create', rule)],
        }))
        scheduleSync()
        return rule
      },

      updateRecurringRule: (id, patch) => {
        set((s) => {
          const recurringRules = s.recurringRules.map((r) => {
            if (r.id !== id) return r
            const frequency = patch.frequency ?? r.frequency
            const interval = patch.interval ?? r.interval
            const dayOfMonth = r.dayOfMonth ?? (frequency === 'monthly' ? new Date(r.nextRunAt).getDate() : undefined)
            const addedToday = new Date(r.createdAt) >= startOfDay(new Date())
            const frequencyChanged = frequency !== r.frequency || interval !== r.interval
            return {
              ...r,
              ...patch,
              frequency,
              interval,
              dayOfMonth,
              nextRunAt: frequencyChanged
                ? initialNextRun(frequency, interval, r.dayOfWeek, dayOfMonth, addedToday ? endOfToday() : undefined).toISOString()
                : r.nextRunAt,
              updatedAt: nowIso(),
            }
          })
          const updated = recurringRules.find((r) => r.id === id)
          return {
            recurringRules,
            // Full row, not the patch: the server upserts rules like expenses.
            outbox: updated ? [...s.outbox, op('recurringRule', 'update', updated)] : s.outbox,
          }
        })
        scheduleSync()
      },

      deleteRecurringRule: (id) => {
        set((s) => ({
          recurringRules: s.recurringRules.filter((r) => r.id !== id),
          outbox: [...s.outbox, op('recurringRule', 'delete', { id })],
        }))
        scheduleSync()
      },

      clearOutbox: (opIds) =>
        set((s) => ({ outbox: s.outbox.filter((o) => !opIds.includes(o.opId)) })),

      parkOutbox: (opIds, error) =>
        set((s) => ({
          outbox: s.outbox.map((o) =>
            opIds.includes(o.opId) ? { ...o, status: 'parked' as const, error } : o,
          ),
        })),

      retryParked: (opId) =>
        set((s) => ({
          outbox: s.outbox.map((o) =>
            o.opId === opId ? { ...o, status: 'pending' as const, error: undefined } : o,
          ),
        })),

      dismissParked: (opId) =>
        set((s) => ({ outbox: s.outbox.filter((o) => o.opId !== opId) })),

      flushOutbox: () => set({ outbox: [] }),

      /**
       * Merge a server delta pull. The outbox is pushed before pulling, so server
       * rows win: replace/insert by id, drop soft-deleted rows, keep local rows
       * the server didn't mention. A failed push can leave un-pushed ops, so rows
       * with a non-parked outbox op are left alone (neither overwritten nor
       * deleted) and lastSyncAt doesn't advance, so the pull is repeated later.
       */
      mergeRemote: (remote) =>
        set((s) => {
          const protectedIds = (entity: OutboxOp['entity'], key: 'id' | 'month') =>
            new Set(
              s.outbox
                .filter((o) => o.entity === entity && o.status !== 'parked')
                .map((o) => (o.payload as Record<string, unknown> | null)?.[key]),
            )
          const pExp = protectedIds('expense', 'id')
          const pCat = protectedIds('category', 'id')
          const pRule = protectedIds('recurringRule', 'id')
          const pBudget = protectedIds('budget', 'month')
          let skipped = false
          const isProtected = (ids: Set<unknown>, id: string) => {
            if (!ids.has(id)) return false
            skipped = true
            return true
          }
          const expenseById = new Map(s.expenses.map((e) => [e.id, e]))
          for (const row of remote.expenses) {
            if (isProtected(pExp, row.id)) continue
            if (row.deletedAt) expenseById.delete(row.id)
            else {
              const { deletedAt: _d, ...rest } = row
              expenseById.set(row.id, {
                ...rest,
                amount: fromWire(row),
                note: rest.note ?? undefined,
                merchant: rest.merchant ?? undefined,
                location: rest.location ?? undefined,
              })
            }
          }
          const categoryById = new Map(s.categories.map((c) => [c.id, c]))
          for (const row of remote.categories) {
            if (isProtected(pCat, row.id)) continue
            if (row.deletedAt) categoryById.delete(row.id)
            else
              categoryById.set(row.id, {
                id: row.id,
                name: row.name,
                icon: row.icon,
                color: row.color,
                isDefault: row.isDefault,
                sortOrder: row.sortOrder,
              })
          }
          const budgets = { ...s.budgets }
          for (const b of remote.budgets) {
            if (isProtected(pBudget, b.month)) continue
            budgets[b.month] = { month: b.month, amount: fromWire(b), updatedAt: b.updatedAt }
          }
          const ruleById = new Map(s.recurringRules.map((r) => [r.id, r]))
          for (const row of remote.recurringRules ?? []) {
            if (isProtected(pRule, row.id)) continue
            if (row.deletedAt) ruleById.delete(row.id)
            else {
              const { deletedAt: _d, ...rest } = row
              ruleById.set(row.id, {
                ...rest,
                amount: fromWire(row),
                note: rest.note ?? undefined,
                merchant: rest.merchant ?? undefined,
                lastRunAt: rest.lastRunAt ?? undefined,
                dayOfWeek: rest.dayOfWeek ?? undefined,
                dayOfMonth: rest.dayOfMonth ?? undefined,
              })
            }
          }
          return {
            expenses: [...expenseById.values()].sort((a, b) =>
              b.occurredAt.localeCompare(a.occurredAt),
            ),
            categories: [...categoryById.values()].sort((a, b) => a.sortOrder - b.sortOrder),
            budgets,
            recurringRules: [...ruleById.values()].sort((a, b) =>
              a.nextRunAt.localeCompare(b.nextRunAt),
            ),
            lastSyncAt: skipped ? s.lastSyncAt : remote.serverTime,
          }
        }),

      resetAll: () =>
        set({
          expenses: [],
          categories: DEFAULT_CATEGORIES,
          budgets: {},
          recurringRules: [],
          outbox: [],
          lastSyncAt: null,
        }),
    }),
    {
      name: STORAGE_KEY,
      version: 2,
      storage: createJSONStorage(() => localStorageWithQuotaWarning),
      migrate: migrateDataStore,
    },
  ),
)
