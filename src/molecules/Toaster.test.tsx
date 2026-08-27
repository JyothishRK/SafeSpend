import { fireEvent, render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it } from 'vitest'
import { Toaster } from './Toaster'
import { useToastStore } from '@/shared/stores/useToastStore'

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
})
