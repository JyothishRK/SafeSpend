import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { Segmented } from './segmented'

const options: { value: 'this' | 'last'; label: string }[] = [
  { value: 'this', label: 'This month' },
  { value: 'last', label: 'Last month' },
]

describe('Segmented', () => {
  it('renders one radio per option with the active one checked', () => {
    render(<Segmented options={options} value="this" onChange={vi.fn()} />)
    const active = screen.getByRole('radio', { name: 'This month' })
    const inactive = screen.getByRole('radio', { name: 'Last month' })
    expect(active).toHaveAttribute('aria-checked', 'true')
    expect(inactive).toHaveAttribute('aria-checked', 'false')
  })

  it('calls onChange with the clicked option value', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Segmented options={options} value="this" onChange={onChange} />)
    await user.click(screen.getByRole('radio', { name: 'Last month' }))
    expect(onChange).toHaveBeenCalledWith('last')
  })

  it('ArrowRight from the first option moves selection to the next one (wrapping is index-based on the focused option, not the current value)', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Segmented options={options} value="this" onChange={onChange} />)
    screen.getByRole('radio', { name: 'This month' }).focus()
    await user.keyboard('{ArrowRight}')
    expect(onChange).toHaveBeenLastCalledWith('last')
  })

  it('ArrowLeft from the first option wraps around to the last one', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(<Segmented options={options} value="this" onChange={onChange} />)
    screen.getByRole('radio', { name: 'This month' }).focus()
    await user.keyboard('{ArrowLeft}')
    expect(onChange).toHaveBeenLastCalledWith('last')
  })

  it('applies the aria-label passed through', () => {
    render(<Segmented options={options} value="this" onChange={vi.fn()} aria-label="Month" />)
    expect(screen.getByRole('radiogroup', { name: 'Month' })).toBeInTheDocument()
  })
})
