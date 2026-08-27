import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Skeleton } from './skeleton'

describe('Skeleton', () => {
  it('renders with pulse animation classes', () => {
    render(<Skeleton data-testid="skeleton" />)
    const skeleton = screen.getByTestId('skeleton')
    expect(skeleton).toBeInTheDocument()
    expect(skeleton.className).toContain('animate-pulse')
    expect(skeleton.className).toContain('bg-muted')
  })

  it('merges a custom className', () => {
    render(<Skeleton data-testid="skeleton" className="h-4 w-full" />)
    expect(screen.getByTestId('skeleton').className).toContain('h-4')
  })

  it('forwards arbitrary props', () => {
    render(<Skeleton data-testid="skeleton" aria-label="loading" />)
    expect(screen.getByTestId('skeleton')).toHaveAttribute('aria-label', 'loading')
  })
})
