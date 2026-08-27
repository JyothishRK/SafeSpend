import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Select } from './select'

describe('Select', () => {
  it('renders options', () => {
    render(
      <Select defaultValue="a">
        <option value="a">Alpha</option>
        <option value="b">Beta</option>
      </Select>,
    )
    expect(screen.getByRole('combobox')).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Alpha' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Beta' })).toBeInTheDocument()
  })

  it('fires onChange and reflects the selected value', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <Select defaultValue="a" onChange={onChange}>
        <option value="a">Alpha</option>
        <option value="b">Beta</option>
      </Select>,
    )
    const select = screen.getByRole('combobox') as HTMLSelectElement
    await user.selectOptions(select, 'b')
    expect(onChange).toHaveBeenCalled()
    expect(select.value).toBe('b')
  })

  it('is disabled', () => {
    render(
      <Select disabled defaultValue="a">
        <option value="a">Alpha</option>
      </Select>,
    )
    expect(screen.getByRole('combobox')).toBeDisabled()
  })

  it('merges a custom className', () => {
    render(
      <Select className="custom-select" defaultValue="a">
        <option value="a">Alpha</option>
      </Select>,
    )
    expect(screen.getByRole('combobox').className).toContain('custom-select')
  })
})
