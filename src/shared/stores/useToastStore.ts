import { create } from 'zustand'
import type { Expense } from '@/types'
import { useDataStore } from './useDataStore'

export interface ToastAction {
  label: string
  onClick: () => void
}

export interface Toast {
  id: number
  message: string
  variant: 'default' | 'success' | 'error'
  action?: ToastAction
}

interface ToastState {
  toasts: Toast[]
  dismiss: (id: number) => void
}

let nextId = 1

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  dismiss: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
}))

export function toast(
  message: string,
  variant: Toast['variant'] = 'default',
  options: { action?: ToastAction; duration?: number } = {},
) {
  const id = nextId++
  const { action } = options
  useToastStore.setState((s) => ({ toasts: [...s.toasts, { id, message, variant, action }] }))
  const duration = options.duration ?? (action || variant === 'error' ? 5000 : 3200)
  setTimeout(() => useToastStore.getState().dismiss(id), duration)
}

/**
 * Delete now, offer Undo. Undo re-adds the expense through addExpense, so the
 * restored row gets a fresh id and timestamps.
 */
export function deleteExpenseWithUndo(expense: Expense) {
  const { id: _id, createdAt: _createdAt, updatedAt: _updatedAt, ...input } = expense
  useDataStore.getState().deleteExpense(expense.id)
  toast('Expense deleted', 'success', {
    action: { label: 'Undo', onClick: () => useDataStore.getState().addExpense(input) },
  })
}
