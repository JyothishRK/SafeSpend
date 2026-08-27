import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it } from 'vitest'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useUiStore } from '@/shared/stores/useUiStore'
import type { Category, Expense, RecurringRule } from '@/types'
import { ExpenseDetailsSheet } from './ExpenseDetailsSheet'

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

function makeRule(overrides: Partial<RecurringRule> = {}): RecurringRule {
  return {
    id: 'rule-1',
    amount: 12550,
    title: 'Lunch',
    categoryId: 'cat-food',
    paymentMethod: 'upi',
    frequency: 'monthly',
    interval: 1,
    nextRunAt: new Date('2026-09-20T09:00:00').toISOString(),
    active: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  }
}

describe('ExpenseDetailsSheet', () => {
  afterEach(() => {
    useDataStore.setState({ expenses: [], categories: [category], recurringRules: [] })
    useUiStore.setState({ detailsId: null })
  })

  it('renders nothing open when there is no detailsId', () => {
    useDataStore.setState({ expenses: [], categories: [category], recurringRules: [] })
    useUiStore.setState({ detailsId: null })
    render(<ExpenseDetailsSheet />)
    expect(screen.queryByText('Delete')).not.toBeInTheDocument()
  })

  it('shows expense details when detailsId matches an expense', () => {
    const expense = makeExpense()
    useDataStore.setState({ expenses: [expense], categories: [category], recurringRules: [] })
    useUiStore.setState({ detailsId: expense.id })
    render(<ExpenseDetailsSheet />)
    expect(screen.getByText('Lunch')).toBeInTheDocument()
    expect(screen.getByText('₹125.50')).toBeInTheDocument()
  })

  it('does not show "Manage recurring" when the expense has no recurringRuleId', () => {
    const expense = makeExpense({ isRecurring: false })
    useDataStore.setState({ expenses: [expense], categories: [category], recurringRules: [] })
    useUiStore.setState({ detailsId: expense.id })
    render(<ExpenseDetailsSheet />)
    expect(screen.queryByText('Manage recurring')).not.toBeInTheDocument()
  })

  it('does not show "Manage recurring" when recurringRuleId points at a rule that no longer exists', () => {
    const expense = makeExpense({ recurringRuleId: 'gone' })
    useDataStore.setState({ expenses: [expense], categories: [category], recurringRules: [] })
    useUiStore.setState({ detailsId: expense.id })
    render(<ExpenseDetailsSheet />)
    expect(screen.queryByText('Manage recurring')).not.toBeInTheDocument()
  })

  it('shows "Manage recurring" when the expense has a matching recurringRuleId', () => {
    const rule = makeRule()
    const expense = makeExpense({ recurringRuleId: rule.id, isRecurring: true })
    useDataStore.setState({ expenses: [expense], categories: [category], recurringRules: [rule] })
    useUiStore.setState({ detailsId: expense.id })
    render(<ExpenseDetailsSheet />)
    expect(screen.getByText('Manage recurring')).toBeInTheDocument()
  })

  it('requires confirmation before deleting the expense', async () => {
    const user = userEvent.setup()
    const expense = makeExpense()
    useDataStore.setState({ expenses: [expense], categories: [category], recurringRules: [] })
    useUiStore.setState({ detailsId: expense.id })
    render(<ExpenseDetailsSheet />)

    await user.click(screen.getByRole('button', { name: /delete/i }))
    // Confirm dialog appears, expense is not deleted yet.
    expect(await screen.findByText('Delete this expense?')).toBeInTheDocument()
    expect(useDataStore.getState().expenses).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(useDataStore.getState().expenses).toHaveLength(0)
  })
})
