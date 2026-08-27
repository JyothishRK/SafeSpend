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
