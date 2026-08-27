import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Switch } from './switch'

describe('Switch', () => {
  it('renders unchecked by default', () => {
    render(<Switch aria-label="Recurring" />)
    expect(screen.getByRole('switch', { name: 'Recurring' })).toHaveAttribute(
      'data-state',
      'unchecked',
    )
  })

  it('respects defaultChecked', () => {
    render(<Switch aria-label="Recurring" defaultChecked />)
    expect(screen.getByRole('switch', { name: 'Recurring' })).toHaveAttribute(
      'data-state',
      'checked',
    )
  })

  it('toggles state and calls onCheckedChange when clicked (uncontrolled)', async () => {
    const user = userEvent.setup()
    const onCheckedChange = vi.fn()
    render(<Switch aria-label="Recurring" onCheckedChange={onCheckedChange} />)
    const el = screen.getByRole('switch', { name: 'Recurring' })
    await user.click(el)
    expect(onCheckedChange).toHaveBeenCalledWith(true)
    expect(el).toHaveAttribute('data-state', 'checked')
  })

  it('stays in sync with an externally-controlled `checked` prop', () => {
    const { rerender } = render(<Switch aria-label="Recurring" checked={false} onCheckedChange={vi.fn()} />)
    const el = screen.getByRole('switch', { name: 'Recurring' })
    expect(el).toHaveAttribute('data-state', 'unchecked')
    rerender(<Switch aria-label="Recurring" checked={true} onCheckedChange={vi.fn()} />)
    expect(el).toHaveAttribute('data-state', 'checked')
  })

  it('does not toggle or fire onCheckedChange when disabled', async () => {
    const user = userEvent.setup()
    const onCheckedChange = vi.fn()
    render(<Switch aria-label="Recurring" disabled onCheckedChange={onCheckedChange} />)
    await user.click(screen.getByRole('switch', { name: 'Recurring' }))
    expect(onCheckedChange).not.toHaveBeenCalled()
  })
})
