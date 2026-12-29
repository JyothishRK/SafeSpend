import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as fitTextModule from '@/shared/lib/fitText'
import { useDataStore } from '@/shared/stores/useDataStore'
import { Toaster } from '@/molecules/Toaster'
import { useToastStore } from '@/shared/stores/useToastStore'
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
    useToastStore.setState({ toasts: [] })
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

  it('shrinks a very large amount to fit instead of letting it overflow, the same way the dashboard does', () => {
    const fitTextSpy = vi.spyOn(fitTextModule, 'fitText')
    const expense = makeExpense({ amount: 999_999_999_999 })
    useDataStore.setState({ expenses: [expense], categories: [category], recurringRules: [] })
    useUiStore.setState({ detailsId: expense.id })
    render(<ExpenseDetailsSheet />)
    expect(screen.getByText('₹9,99,99,99,999.99')).toBeInTheDocument()
    expect(fitTextSpy).toHaveBeenCalledWith('₹9,99,99,99,999.99'.length, 48)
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

  it('deletes immediately, closes the sheet and offers Undo', async () => {
    const user = userEvent.setup()
    const expense = makeExpense()
    useDataStore.setState({ expenses: [expense], categories: [category], recurringRules: [] })
    useUiStore.setState({ detailsId: expense.id })
    render(<ExpenseDetailsSheet />)

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(useDataStore.getState().expenses).toHaveLength(0)
    expect(useUiStore.getState().detailsId).toBeNull()
    expect(screen.queryByText('Delete this expense?')).not.toBeInTheDocument()
    const [shown] = useToastStore.getState().toasts
    expect(shown.message).toBe('Expense deleted')
    expect(shown.action?.label).toBe('Undo')
  })

  it('Undo restores the deleted expense with the same fields', async () => {
    const user = userEvent.setup()
    const rule = makeRule()
    const expense = makeExpense({ note: 'team', recurringRuleId: rule.id, isRecurring: true })
    useDataStore.setState({ expenses: [expense], categories: [category], recurringRules: [rule] })
    useUiStore.setState({ detailsId: expense.id })
    render(
      <>
        <ExpenseDetailsSheet />
        <Toaster />
      </>,
    )

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(useDataStore.getState().expenses).toHaveLength(0)
    await user.click(await screen.findByRole('button', { name: 'Undo' }))

    const restored = useDataStore.getState().expenses
    expect(restored).toHaveLength(1)
    const { id: _id, createdAt: _c, updatedAt: _u, ...original } = expense
    expect(restored[0]).toMatchObject(original)
    expect(useToastStore.getState().toasts).toHaveLength(0)
  })
})
