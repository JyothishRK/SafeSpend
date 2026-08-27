import { create } from 'zustand'

export interface Toast {
  id: number
  message: string
  variant: 'default' | 'success' | 'error'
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

export function toast(message: string, variant: Toast['variant'] = 'default') {
  const id = nextId++
  useToastStore.setState((s) => ({ toasts: [...s.toasts, { id, message, variant }] }))
  setTimeout(() => useToastStore.getState().dismiss(id), variant === 'error' ? 5000 : 3200)
}
