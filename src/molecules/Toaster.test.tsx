import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { Toaster } from './Toaster'
import { toast, useToastStore } from '@/shared/stores/useToastStore'

describe('Toaster', () => {
  beforeEach(() => {
    useToastStore.setState({ toasts: [] })
  })

  it('renders nothing when there are no toasts', () => {
    const { container } = render(<Toaster />)
    expect(container.querySelectorAll('button')).toHaveLength(0)
  })

  it('renders a toast message', () => {
    useToastStore.setState({ toasts: [{ id: 1, message: 'Saved', variant: 'default' }] })
    render(<Toaster />)
    expect(screen.getByText('Saved')).toBeInTheDocument()
  })

  it('renders multiple toasts at once', () => {
    useToastStore.setState({
      toasts: [
        { id: 1, message: 'Saved', variant: 'success' },
        { id: 2, message: 'Failed to save', variant: 'error' },
      ],
    })
    render(<Toaster />)
    expect(screen.getByText('Saved')).toBeInTheDocument()
    expect(screen.getByText('Failed to save')).toBeInTheDocument()
  })

  it('dismisses a toast when it is clicked', () => {
    useToastStore.setState({ toasts: [{ id: 1, message: 'Saved', variant: 'default' }] })
    render(<Toaster />)
    fireEvent.click(screen.getByText('Saved'))
    expect(useToastStore.getState().toasts).toHaveLength(0)
  })

  it('renders an action as its own button, not nested in a button', () => {
    const onClick = vi.fn()
    useToastStore.setState({
      toasts: [{ id: 1, message: 'Expense deleted', variant: 'success', action: { label: 'Undo', onClick } }],
    })
    render(<Toaster />)
    const undo = screen.getByRole('button', { name: 'Undo' })
    expect(screen.getAllByRole('button')).toEqual([undo])
    expect(undo.parentElement?.closest('button')).toBeNull()

    fireEvent.click(undo)
    expect(onClick).toHaveBeenCalledOnce()
    expect(useToastStore.getState().toasts).toHaveLength(0)
  })

  it('keeps an action toast for 5s by default and honours a custom duration', () => {
    vi.useFakeTimers()
    try {
      toast('Plain')
      toast('With action', 'success', { action: { label: 'Undo', onClick: () => {} } })
      toast('Short', 'default', { duration: 1000 })
      vi.advanceTimersByTime(1000)
      expect(useToastStore.getState().toasts.map((t) => t.message)).toEqual(['Plain', 'With action'])
      vi.advanceTimersByTime(2200)
      expect(useToastStore.getState().toasts.map((t) => t.message)).toEqual(['With action'])
      vi.advanceTimersByTime(1800)
      expect(useToastStore.getState().toasts).toHaveLength(0)
    } finally {
      vi.useRealTimers()
    }
  })
})
