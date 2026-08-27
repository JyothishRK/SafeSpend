import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Input } from './input'

describe('Input', () => {
  it('renders with a placeholder', () => {
    render(<Input placeholder="Amount" />)
    expect(screen.getByPlaceholderText('Amount')).toBeInTheDocument()
  })

  it('fires onChange and reflects typed value', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Input placeholder="Amount" onChange={onChange} />)
    const input = screen.getByPlaceholderText('Amount')
    await user.type(input, '100')
    expect(onChange).toHaveBeenCalled()
    expect(input).toHaveValue('100')
  })

  it('is disabled and blocks typing', async () => {
    const user = userEvent.setup()
    render(<Input placeholder="Amount" disabled />)
    const input = screen.getByPlaceholderText('Amount')
    expect(input).toBeDisabled()
    await user.type(input, '100')
    expect(input).toHaveValue('')
  })

  it('merges a custom className', () => {
    render(<Input placeholder="Amount" className="custom-input" />)
    expect(screen.getByPlaceholderText('Amount').className).toContain('custom-input')
  })
})
