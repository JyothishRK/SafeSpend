import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Textarea } from './textarea'

describe('Textarea', () => {
  it('renders with a placeholder', () => {
    render(<Textarea placeholder="Notes" />)
    expect(screen.getByPlaceholderText('Notes')).toBeInTheDocument()
  })

  it('fires onChange and reflects typed value', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Textarea placeholder="Notes" onChange={onChange} />)
    const textarea = screen.getByPlaceholderText('Notes')
    await user.type(textarea, 'hello world')
    expect(onChange).toHaveBeenCalled()
    expect(textarea).toHaveValue('hello world')
  })

  it('is disabled and blocks typing', async () => {
    const user = userEvent.setup()
    render(<Textarea placeholder="Notes" disabled />)
    const textarea = screen.getByPlaceholderText('Notes')
    expect(textarea).toBeDisabled()
    await user.type(textarea, 'hello')
    expect(textarea).toHaveValue('')
  })

  it('merges a custom className', () => {
    render(<Textarea placeholder="Notes" className="custom-textarea" />)
    expect(screen.getByPlaceholderText('Notes').className).toContain('custom-textarea')
  })
})
