import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useUiStore } from '@/shared/stores/useUiStore'
import type { Category, Expense } from '@/types'
import { ExpenseCard } from './ExpenseCard'

const category: Category = {
  id: 'cat-food',
  name: 'Food',
  icon: 'utensils',
  color: 'orange',
  isDefault: true,
  sortOrder: 0,
}

function makeExpense(overrides: Partial<Expense> = {}): Expense {
  return {
    id: 'exp-1',
    amount: 12550,
    title: 'Lunch',
    categoryId: 'cat-food',
    occurredAt: new Date('2026-08-20T12:30:00').toISOString(),
    paymentMethod: 'upi',
    isRecurring: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  }
}

describe('ExpenseCard', () => {
  afterEach(() => {
    useDataStore.setState({ categories: [category] })
    useUiStore.setState({ detailsId: null })
  })

  it('renders title, category name, note, and formatted amount', () => {
    useDataStore.setState({ categories: [category] })
    render(<ExpenseCard expense={makeExpense({ note: 'with friends' })} />)
    expect(screen.getByText('Lunch')).toBeInTheDocument()
    expect(screen.getByText(/Food/)).toBeInTheDocument()
    expect(screen.getByText(/with friends/)).toBeInTheDocument()
    expect(screen.getByText('₹125.50')).toBeInTheDocument()
  })

  it('falls back to "Others" when category is missing', () => {
    useDataStore.setState({ categories: [category] })
    render(<ExpenseCard expense={makeExpense({ categoryId: 'nonexistent' })} />)
    expect(screen.getByText('Others')).toBeInTheDocument()
  })

  it('opens details for this expense when clicked', async () => {
    useDataStore.setState({ categories: [category] })
    const user = userEvent.setup()
    render(<ExpenseCard expense={makeExpense()} />)
    await user.click(screen.getByRole('button'))
    expect(useUiStore.getState().detailsId).toBe('exp-1')
  })
})
