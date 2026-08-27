import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { ConfirmDialog } from './ConfirmDialog'

describe('ConfirmDialog', () => {
  it('renders nothing when closed', () => {
    render(
      <ConfirmDialog
        open={false}
        onOpenChange={() => {}}
        title="Delete expense"
        description="This can't be undone."
        onConfirm={() => {}}
      />,
    )
    expect(screen.queryByText('Delete expense')).not.toBeInTheDocument()
  })

  it('renders title and description when open', () => {
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Delete expense"
        description="This can't be undone."
        onConfirm={() => {}}
      />,
    )
    expect(screen.getByText('Delete expense')).toBeInTheDocument()
    expect(screen.getByText("This can't be undone.")).toBeInTheDocument()
  })

  it('fires onConfirm and closes when the confirm button is clicked', () => {
    const onConfirm = vi.fn()
    const onOpenChange = vi.fn()
    render(
      <ConfirmDialog
        open
        onOpenChange={onOpenChange}
        title="Delete expense"
        description="This can't be undone."
        onConfirm={onConfirm}
        confirmLabel="Delete"
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('does not fire onConfirm when cancel is clicked', () => {
    const onConfirm = vi.fn()
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Delete expense"
        description="This can't be undone."
        onConfirm={onConfirm}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(onConfirm).not.toHaveBeenCalled()
  })

  it('disables the confirm button when confirmDisabled is true', () => {
    render(
      <ConfirmDialog
        open
        onOpenChange={() => {}}
        title="Delete expense"
        description="This can't be undone."
        onConfirm={() => {}}
        confirmDisabled
        confirmLabel="Delete"
      />,
    )
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled()
  })
})
