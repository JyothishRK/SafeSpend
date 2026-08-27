import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Badge } from './badge'

describe('Badge', () => {
  it('renders children with default variant classes', () => {
    render(<Badge>New</Badge>)
    const badge = screen.getByText('New')
    expect(badge).toBeInTheDocument()
    expect(badge.className).toContain('bg-primary/12')
  })

  it('applies the muted variant classes', () => {
    render(<Badge variant="muted">Muted</Badge>)
    expect(screen.getByText('Muted').className).toContain('bg-muted')
  })

  it('applies the destructive variant classes', () => {
    render(<Badge variant="destructive">Danger</Badge>)
    expect(screen.getByText('Danger').className).toContain('bg-destructive/12')
  })

  it('applies the warning variant classes', () => {
    render(<Badge variant="warning">Warn</Badge>)
    expect(screen.getByText('Warn').className).toContain('bg-warning/15')
  })

  it('merges a custom className', () => {
    render(<Badge className="custom-class">Custom</Badge>)
    expect(screen.getByText('Custom').className).toContain('custom-class')
  })
})
