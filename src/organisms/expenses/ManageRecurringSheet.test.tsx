import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useDataStore } from '@/shared/stores/useDataStore'
import type { RecurringRule } from '@/types'
import { ManageRecurringSheet } from './ManageRecurringSheet'

function makeRule(overrides: Partial<RecurringRule> = {}): RecurringRule {
  return {
    id: 'rule-1',
    amount: 19900,
    title: 'Gym membership',
    categoryId: 'cat-bills',
    paymentMethod: 'upi',
    frequency: 'monthly',
    interval: 1,
    nextRunAt: new Date('2026-09-27T09:00:00').toISOString(),
    active: true,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    ...overrides,
  }
}

describe('ManageRecurringSheet', () => {
  afterEach(() => {
    useDataStore.setState({ recurringRules: [] })
  })

  it('renders nothing when ruleId is null', () => {
    render(<ManageRecurringSheet ruleId={null} onClose={vi.fn()} />)
    expect(screen.queryByText('Manage recurring')).not.toBeInTheDocument()
  })

  it('prefills amount and frequency from the matching rule', () => {
    const rule = makeRule()
    useDataStore.setState({ recurringRules: [rule] })
    render(<ManageRecurringSheet ruleId={rule.id} onClose={vi.fn()} />)
    expect(screen.getByLabelText('Amount')).toHaveValue(199)
    expect(screen.getByLabelText('Repeat')).toHaveValue('monthly')
  })

  it('Save changes calls updateRecurringRule with the edited amount and closes', async () => {
    const user = userEvent.setup()
    const rule = makeRule()
    useDataStore.setState({ recurringRules: [rule] })
    const onClose = vi.fn()
    render(<ManageRecurringSheet ruleId={rule.id} onClose={onClose} />)

    await user.clear(screen.getByLabelText('Amount'))
    await user.type(screen.getByLabelText('Amount'), '249')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    expect(useDataStore.getState().recurringRules[0]?.amount).toBe(24900)
    expect(onClose).toHaveBeenCalled()
  })

  it('shows the interval with a plain-language summary and saves an edited one', async () => {
    const user = userEvent.setup()
    const rule = makeRule({ frequency: 'weekly', interval: 2 })
    useDataStore.setState({ recurringRules: [rule] })
    render(<ManageRecurringSheet ruleId={rule.id} onClose={vi.fn()} />)

    expect(screen.getByLabelText('Every')).toHaveValue(2)
    expect(screen.getByText('Repeats every 2 weeks')).toBeInTheDocument()

    await user.clear(screen.getByLabelText('Every'))
    await user.type(screen.getByLabelText('Every'), '3')
    expect(screen.getByText('Repeats every 3 weeks')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Save changes' }))

    const saved = useDataStore.getState().recurringRules[0]
    expect(saved?.interval).toBe(3)
    expect(saved?.frequency).toBe('weekly')
  })

  it('summarises an interval of 1 without a number', () => {
    const rule = makeRule()
    useDataStore.setState({ recurringRules: [rule] })
    render(<ManageRecurringSheet ruleId={rule.id} onClose={vi.fn()} />)
    expect(screen.getByText('Repeats every month')).toBeInTheDocument()
  })

  it('rejects an out-of-range interval with an inline error and disables Save', async () => {
    const user = userEvent.setup()
    const rule = makeRule()
    useDataStore.setState({ recurringRules: [rule] })
    render(<ManageRecurringSheet ruleId={rule.id} onClose={vi.fn()} />)

    await user.clear(screen.getByLabelText('Every'))
    await user.type(screen.getByLabelText('Every'), '0')
    expect(screen.getByText('Enter a whole number from 1 to 12')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  })

  it('Save changes is disabled when the amount is 0', async () => {
    const user = userEvent.setup()
    const rule = makeRule()
    useDataStore.setState({ recurringRules: [rule] })
    render(<ManageRecurringSheet ruleId={rule.id} onClose={vi.fn()} />)

    await user.clear(screen.getByLabelText('Amount'))
    await user.type(screen.getByLabelText('Amount'), '0')
    expect(screen.getByRole('button', { name: 'Save changes' })).toBeDisabled()
  })

  it('Cancel recurring requires confirmation, then calls deleteRecurringRule and closes', async () => {
    const user = userEvent.setup()
    const rule = makeRule()
    useDataStore.setState({ recurringRules: [rule] })
    const onClose = vi.fn()
    render(<ManageRecurringSheet ruleId={rule.id} onClose={onClose} />)

    await user.click(screen.getByRole('button', { name: 'Cancel recurring' }))
    expect(await screen.findByText('Cancel this recurring expense?')).toBeInTheDocument()
    expect(useDataStore.getState().recurringRules).toHaveLength(1)

    await user.click(screen.getByRole('button', { name: 'Delete' }))
    expect(useDataStore.getState().recurringRules).toHaveLength(0)
    expect(onClose).toHaveBeenCalled()
  })
})
