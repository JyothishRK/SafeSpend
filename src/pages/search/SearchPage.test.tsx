import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/constants/categories'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import type { Expense } from '@/types'
import SearchPage from './SearchPage'

const initialData = useDataStore.getState()
const initialSettings = useSettingsStore.getState()

function makeExpense(i: number, title: string): Expense {
  return {
    id: `exp-${title.toLowerCase()}-${i}`,
    amount: 1000 + i,
    title: `${title} ${i}`,
    categoryId: 'cat-food',
    occurredAt: new Date(2026, 7, 1 + (i % 25), 12, 0).toISOString(),
    paymentMethod: 'upi',
    isRecurring: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  }
}

function renderSearch() {
  return render(
    <MemoryRouter>
      <SearchPage />
    </MemoryRouter>,
  )
}

function seed(coffee: number, bus: number) {
  const expenses = [
    ...Array.from({ length: coffee }, (_, i) => makeExpense(i, 'Coffee')),
    ...Array.from({ length: bus }, (_, i) => makeExpense(i, 'Bus')),
  ]
  useDataStore.setState({ expenses, categories: DEFAULT_CATEGORIES })
  useSettingsStore.setState({ currency: 'INR' })
}

describe('SearchPage', () => {
  afterEach(() => {
    useDataStore.setState(initialData, true)
    useSettingsStore.setState(initialSettings, true)
  })

  it('has a main heading for the page', () => {
    seed(3, 0)
    renderSearch()
    expect(screen.getByRole('heading', { level: 1, name: 'Search' })).toBeInTheDocument()
  })

  it('renders only the first 50 matches and reveals more with "Show more"', async () => {
    const user = userEvent.setup()
    seed(120, 0)
    renderSearch()

    expect(screen.getByText('120 expenses')).toBeInTheDocument()
    expect(screen.getAllByText(/^Coffee \d+$/)).toHaveLength(50)

    const showMore = screen.getByRole('button', { name: /Show more/ })
    expect(showMore).toHaveTextContent('70 left')

    await user.click(showMore)
    expect(screen.getAllByText(/^Coffee \d+$/)).toHaveLength(100)
    expect(screen.getByRole('button', { name: /Show more/ })).toHaveTextContent('20 left')

    await user.click(screen.getByRole('button', { name: /Show more/ }))
    expect(screen.getAllByText(/^Coffee \d+$/)).toHaveLength(120)
    expect(screen.queryByRole('button', { name: /Show more/ })).not.toBeInTheDocument()
  })

  it('does not show "Show more" when everything fits on one page', () => {
    seed(10, 0)
    renderSearch()
    expect(screen.getAllByText(/^Coffee \d+$/)).toHaveLength(10)
    expect(screen.queryByRole('button', { name: /Show more/ })).not.toBeInTheDocument()
  })

  it('narrows results as the user types, without blocking the input', async () => {
    const user = userEvent.setup()
    seed(120, 5)
    renderSearch()

    const search = screen.getByRole('textbox', { name: 'Search expenses' })
    await user.type(search, 'bus')

    expect(search).toHaveValue('bus')
    await waitFor(() => expect(screen.getByText('5 expenses')).toBeInTheDocument())
    // Removed rows may linger for their exit animation, so wait for them to leave.
    await waitFor(() => expect(screen.queryByText(/^Coffee \d+$/)).not.toBeInTheDocument())
    expect(screen.getAllByText(/^Bus \d+$/)).toHaveLength(5)
    expect(screen.queryByRole('button', { name: /Show more/ })).not.toBeInTheDocument()
  })

  it('associates every filter label with its control', async () => {
    const user = userEvent.setup()
    seed(3, 0)
    renderSearch()

    await user.click(screen.getByRole('button', { name: 'Filters' }))

    expect(screen.getByLabelText('Category').tagName).toBe('SELECT')
    expect(screen.getByLabelText('Payment').tagName).toBe('SELECT')
    expect(screen.getByLabelText('From')).toHaveAttribute('type', 'date')
    expect(screen.getByLabelText('To')).toHaveAttribute('type', 'date')
    expect(screen.getByLabelText('Min amount')).toHaveAttribute('type', 'number')
    expect(screen.getByLabelText('Max amount')).toHaveAttribute('type', 'number')
  })
})
