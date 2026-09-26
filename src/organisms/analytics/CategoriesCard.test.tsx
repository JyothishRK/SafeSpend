import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import type { Category } from '@/types'
import { CategoriesCard } from './CategoriesCard'

const groceries: Category = {
  id: 'cat-groceries',
  name: 'Groceries',
  icon: 'shopping-cart',
  color: 'lime',
  isDefault: true,
  sortOrder: 0,
}

function renderCard(props: Partial<Parameters<typeof CategoriesCard>[0]> = {}) {
  const onSelect = vi.fn()
  render(
    <MemoryRouter>
      <CategoriesCard
        items={[{ category: groceries, total: 30000, share: 0.6 }]}
        currency="INR"
        onSelect={onSelect}
        {...props}
      />
    </MemoryRouter>,
  )
  return { onSelect }
}

describe('CategoriesCard', () => {
  it('renders each category with its amount and share', () => {
    renderCard()
    expect(screen.getByText('Groceries')).toBeInTheDocument()
    expect(screen.getByText('₹300 · 60%')).toBeInTheDocument()
  })

  it('drills into the clicked category', async () => {
    const user = userEvent.setup()
    const { onSelect } = renderCard()
    await user.click(screen.getByRole('button', { name: /Groceries/ }))
    expect(onSelect).toHaveBeenCalledWith('cat-groceries')
  })

  it('renders an uncategorised row as a disabled "Others"', () => {
    renderCard({ items: [{ total: 1000, share: 0.1 }] })
    expect(screen.getByRole('button', { name: /Others/ })).toBeDisabled()
  })

  it('links out to the full category list', () => {
    renderCard()
    expect(screen.getByRole('link', { name: 'All' })).toHaveAttribute('href', '/categories')
  })

  it('says so when the month has no spend', () => {
    renderCard({ items: [] })
    expect(screen.getByText('Nothing spent yet.')).toBeInTheDocument()
  })
})
