import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/constants/categories'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import type { Expense } from '@/types'
import DashboardPage from './DashboardPage'

const fixedNow = new Date(2026, 0, 15, 12, 0, 0) // Jan 15 2026, 31 days in month
const month = '2026-01'

let idCounter = 0
function makeExpense(amount: number, occurredAt: string): Expense {
  idCounter += 1
  return {
    id: `e${idCounter}`,
    amount,
    title: 'Test expense',
    categoryId: DEFAULT_CATEGORIES[0]!.id,
    occurredAt,
    paymentMethod: 'cash',
    isRecurring: false,
    createdAt: occurredAt,
    updatedAt: occurredAt,
  }
}

function renderDashboard() {
  return render(
    <MemoryRouter>
      <DashboardPage />
    </MemoryRouter>,
  )
}

describe('DashboardPage', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(fixedNow)
    useSettingsStore.setState({ currency: 'INR' })
  })

  afterEach(() => {
    vi.useRealTimers()
    useDataStore.setState({ expenses: [], budgets: {}, categories: DEFAULT_CATEGORIES })
  })

  it('hides Savings and On pace to save until there is spending history from before today', () => {
    useDataStore.setState({
      budgets: { [month]: { month, amount: 100000, updatedAt: '' } },
      expenses: [makeExpense(500, '2026-01-15T08:00:00')], // only today
    })
    renderDashboard()

    expect(screen.getByText('Savings').nextSibling).toHaveTextContent('—')
    expect(screen.getByText('On pace to save').nextSibling).toHaveTextContent('—')
  })

  it('shows Savings and On pace to save once an expense exists from before today', () => {
    useDataStore.setState({
      budgets: { [month]: { month, amount: 100000, updatedAt: '' } },
      expenses: [
        makeExpense(500, '2026-01-10T08:00:00'), // history
        makeExpense(500, '2026-01-15T08:00:00'), // today
      ],
    })
    renderDashboard()

    expect(screen.getByText('Savings').nextSibling).not.toHaveTextContent('—')
    expect(screen.getByText('On pace to save').nextSibling).not.toHaveTextContent('—')
  })

  it('floors the safe-to-spend-today figure rather than rounding up', () => {
    // dailyLimit = floor(310000/31) = 10000 (₹100). remainingDays = 17.
    // safeToday = floor((310000 - 0) / 17) = floor(18235.29...) = 18235 → whole-unit floor = ₹182, not ₹183.
    useDataStore.setState({
      budgets: { [month]: { month, amount: 310000, updatedAt: '' } },
      expenses: [],
    })
    renderDashboard()

    expect(screen.getByText('/ ₹182')).toBeInTheDocument()
    expect(screen.queryByText('/ ₹183')).not.toBeInTheDocument()
  })
})
