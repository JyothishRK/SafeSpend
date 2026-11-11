import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useToastStore } from '@/shared/stores/useToastStore'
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
    useDataStore.setState({ categories: [category], expenses: [] })
    useUiStore.setState({ detailsId: null, expenseSheet: { open: false } })
    useToastStore.setState({ toasts: [] })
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

  it('keeps the swipe actions out of the accessibility tree and tab order until revealed', () => {
    useDataStore.setState({ categories: [category] })
    render(<ExpenseCard expense={makeExpense()} />)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    expect(screen.queryByRole('button', { name: 'Edit Lunch' })).not.toBeInTheDocument()
    for (const name of ['Edit Lunch', 'Delete Lunch']) {
      const action = screen.getByRole('button', { name, hidden: true })
      expect(action).toHaveAttribute('tabindex', '-1')
      expect(action.closest('[aria-hidden="true"]')).not.toBeNull()
    }
  })

  it('Edit action opens the expense form for this expense', () => {
    useDataStore.setState({ categories: [category] })
    const expense = makeExpense()
    render(<ExpenseCard expense={expense} />)
    fireEvent.click(screen.getByRole('button', { name: 'Edit Lunch', hidden: true }))
    expect(useUiStore.getState().expenseSheet).toMatchObject({ open: true, expense })
    expect(useUiStore.getState().detailsId).toBeNull()
  })

  it('Delete action removes the expense and offers Undo that restores it', () => {
    const expense = makeExpense()
    useDataStore.setState({ categories: [category], expenses: [expense] })
    render(<ExpenseCard expense={expense} />)
    fireEvent.click(screen.getByRole('button', { name: 'Delete Lunch', hidden: true }))
    expect(useDataStore.getState().expenses).toHaveLength(0)

    const [shown] = useToastStore.getState().toasts
    expect(shown).toMatchObject({ message: 'Expense deleted', action: { label: 'Undo' } })
    shown.action?.onClick()
    expect(useDataStore.getState().expenses).toHaveLength(1)
    expect(useDataStore.getState().expenses[0]).toMatchObject({
      title: 'Lunch',
      amount: 12550,
      categoryId: 'cat-food',
      occurredAt: expense.occurredAt,
    })
  })
})
