import { render, screen } from '@testing-library/react'
import { Info } from 'lucide-react'
import { describe, expect, it } from 'vitest'
import { EmptyState } from './EmptyState'

describe('EmptyState', () => {
  it('renders the title', () => {
    render(<EmptyState icon={Info} title="No expenses yet" />)
    expect(screen.getByText('No expenses yet')).toBeInTheDocument()
  })

  it('renders the description when provided', () => {
    render(<EmptyState icon={Info} title="Title" description="Add your first expense" />)
    expect(screen.getByText('Add your first expense')).toBeInTheDocument()
  })

  it('omits the description paragraph when not provided', () => {
    const { container } = render(<EmptyState icon={Info} title="Title" />)
    expect(container.querySelectorAll('p')).toHaveLength(1)
  })

  it('renders the action node when provided', () => {
    render(<EmptyState icon={Info} title="Title" action={<button>Add expense</button>} />)
    expect(screen.getByRole('button', { name: 'Add expense' })).toBeInTheDocument()
  })
})
