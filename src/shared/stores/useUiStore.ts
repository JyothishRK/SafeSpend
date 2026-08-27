import { create } from 'zustand'
import type { Expense } from '@/types'

/**
 * Global sheet coordination — the expense form/details sheets are mounted
 * once in AppLayout and can be opened from anywhere (FAB, lists, calendar).
 */
interface UiState {
  expenseSheet: { open: boolean; expense?: Expense; defaultDate?: Date }
  detailsId: string | null
  openExpenseSheet: (opts?: { expense?: Expense; defaultDate?: Date }) => void
  closeExpenseSheet: () => void
  openDetails: (id: string) => void
  closeDetails: () => void
}

export const useUiStore = create<UiState>((set) => ({
  expenseSheet: { open: false },
  detailsId: null,
  openExpenseSheet: (opts) =>
    set({ expenseSheet: { open: true, expense: opts?.expense, defaultDate: opts?.defaultDate } }),
  closeExpenseSheet: () => set((s) => ({ expenseSheet: { ...s.expenseSheet, open: false } })),
  openDetails: (id) => set({ detailsId: id }),
  closeDetails: () => set({ detailsId: null }),
}))
