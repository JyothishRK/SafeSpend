import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import BudgetSetupPage from './BudgetSetupPage'

function renderPage() {
  return render(
    <MemoryRouter>
      <BudgetSetupPage />
    </MemoryRouter>,
  )
}

describe('BudgetSetupPage', () => {
  afterEach(() => {
    useAuthStore.setState({ mode: 'anonymous', user: null, accessToken: null, refreshToken: null })
    useDataStore.setState({ budgets: {} })
    useSettingsStore.setState({ currency: 'INR', currencyChanged: false })
  })

  it('pre-fills the budget field with a real, submittable default (F39)', async () => {
    useAuthStore.setState({ mode: 'guest', user: null, accessToken: null, refreshToken: null })
    const user = userEvent.setup()
    renderPage()

    const input = screen.getByLabelText('Monthly budget') as HTMLInputElement
    // A first-time guest who never touches the field must still be able to
    // submit: the field holds a real value, not only a placeholder.
    expect(input.value).not.toBe('')
    expect(Number(input.value)).toBeGreaterThan(0)

    await user.click(screen.getByRole('button', { name: 'Start tracking' }))
    expect(useDataStore.getState().budgets).not.toEqual({})
  })

  it('still lets the person type their own amount over the pre-filled default', async () => {
    useAuthStore.setState({ mode: 'guest', user: null, accessToken: null, refreshToken: null })
    const user = userEvent.setup()
    renderPage()

    const input = screen.getByLabelText('Monthly budget') as HTMLInputElement
    await user.clear(input)
    await user.type(input, '20000')
    await user.click(screen.getByRole('button', { name: 'Start tracking' }))

    const month = Object.keys(useDataStore.getState().budgets)[0]!
    expect(useDataStore.getState().budgets[month]!.amount).toBe(2000000)
  })

  it('still shows the inline error when cleared to empty and submitted', async () => {
    useAuthStore.setState({ mode: 'guest', user: null, accessToken: null, refreshToken: null })
    const user = userEvent.setup()
    renderPage()

    await user.clear(screen.getByLabelText('Monthly budget'))
    await user.click(screen.getByRole('button', { name: 'Start tracking' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Amount must be greater than 0')
    expect(useDataStore.getState().budgets).toEqual({})
  })
})
