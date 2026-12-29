import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useDataStore } from '@/shared/stores/useDataStore'
import { BudgetSheet } from './BudgetSheet'

describe('BudgetSheet', () => {
  afterEach(() => {
    useDataStore.setState({ budgets: {}, expenses: [] })
  })

  it('save button is disabled while the amount is 0, and no inline error shows before any submit attempt', () => {
    render(<BudgetSheet open onOpenChange={vi.fn()} />)
    expect(screen.getByRole('button', { name: 'Save budget' })).toBeDisabled()
    expect(screen.queryByText('Amount must be greater than 0')).not.toBeInTheDocument()
  })

  it('shows the inline error only after a submit attempt with an empty amount', () => {
    render(<BudgetSheet open onOpenChange={vi.fn()} />)
    // Submitting via the form directly (not a click) — the button is disabled
    // by the same `minor <= 0` condition the touched-state error also checks.
    fireEvent.submit(screen.getByRole('button', { name: 'Save budget' }).closest('form')!)
    expect(screen.getByText('Amount must be greater than 0')).toBeInTheDocument()
  })

  it('refuses an amount that the server cannot store', async () => {
    const user = userEvent.setup()
    render(<BudgetSheet open onOpenChange={vi.fn()} />)
    await user.type(screen.getByRole('spinbutton'), '10000000001')
    expect(screen.getByRole('alert')).toHaveTextContent('Amount must be 10,000,000,000 or less')
    expect(screen.getByRole('button', { name: 'Save budget' })).toBeDisabled()
  })

  it('entering a valid amount enables Save and calls setBudget on submit', async () => {
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    render(<BudgetSheet open onOpenChange={onOpenChange} />)

    await user.type(screen.getByRole('spinbutton'), '15000')
    const saveButton = screen.getByRole('button', { name: 'Save budget' })
    expect(saveButton).toBeEnabled()
    await user.click(saveButton)

    const currentMonth = Object.keys(useDataStore.getState().budgets)[0]
    expect(useDataStore.getState().budgets[currentMonth!]?.amount).toBe(1_500_000)
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('prefills the current month\'s existing budget when reopened', () => {
    const month = new Date().toISOString().slice(0, 7)
    useDataStore.setState({ budgets: { [month]: { month, amount: 500000, updatedAt: new Date().toISOString() } } })
    render(<BudgetSheet open onOpenChange={vi.fn()} />)
    expect(screen.getByRole('spinbutton')).toHaveValue(5000)
  })
})
