import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Progress } from './progress'

describe('Progress', () => {
  it('renders with role progressbar reflecting value', () => {
    render(<Progress value={0.5} />)
    const bar = screen.getByRole('progressbar')
    expect(bar).toHaveAttribute('aria-valuenow', '50')
    expect(bar).toHaveAttribute('aria-valuemin', '0')
    expect(bar).toHaveAttribute('aria-valuemax', '100')
  })

  it('clamps values above 1 to 100', () => {
    render(<Progress value={1.5} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100')
  })

  it('clamps negative values to 0', () => {
    render(<Progress value={-1} />)
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0')
  })

  it('sets the inner bar width from the value', () => {
    render(<Progress value={0.25} />)
    const bar = screen.getByRole('progressbar')
    const inner = bar.firstElementChild as HTMLElement
    expect(inner.style.width).toBe('25%')
  })

  it('supports a custom aria-label', () => {
    render(<Progress value={0.5} aria-label="Budget used" />)
    expect(screen.getByRole('progressbar', { name: 'Budget used' })).toBeInTheDocument()
  })
})
