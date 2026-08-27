import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Card } from './card'

describe('Card', () => {
  it('renders children', () => {
    render(<Card>Card content</Card>)
    expect(screen.getByText('Card content')).toBeInTheDocument()
  })

  it('applies base card classes', () => {
    render(<Card>Content</Card>)
    const card = screen.getByText('Content')
    expect(card.className).toContain('glass-card')
    expect(card.className).toContain('rounded-3xl')
  })

  it('merges a custom className', () => {
    render(<Card className="p-4">Content</Card>)
    expect(screen.getByText('Content').className).toContain('p-4')
  })

  it('forwards arbitrary props', () => {
    render(<Card data-testid="my-card">Content</Card>)
    expect(screen.getByTestId('my-card')).toBeInTheDocument()
  })
})
