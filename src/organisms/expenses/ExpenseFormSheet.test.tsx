import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter } from 'react-router-dom'
import { DEFAULT_CATEGORIES, FALLBACK_CATEGORY_ID } from '@/constants/categories'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useUiStore } from '@/shared/stores/useUiStore'
import { ExpenseFormSheet } from './ExpenseFormSheet'

/** Sheet intercepts every close attempt to run a motion.dev slide-down
 * animation first, which never resolves in jsdom without real rAF timing.
 * Forcing reduced-motion makes the close path synchronous instead. */
function mockReducedMotion(matches: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? matches : false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

function renderSheet() {
  return render(
    <MemoryRouter>
      <ExpenseFormSheet />
    </MemoryRouter>,
  )
}

async function fillMinimalValidExpense(user: ReturnType<typeof userEvent.setup>, amount = '499') {
  await user.type(screen.getByLabelText('Amount'), amount)
  await user.click(screen.getByRole('button', { name: DEFAULT_CATEGORIES[0]!.name }))
  await user.type(screen.getByLabelText('Title'), 'Lunch')
}

describe('ExpenseFormSheet', () => {
  afterEach(() => {
    useDataStore.setState({ expenses: [], categories: DEFAULT_CATEGORIES, recurringRules: [] })
    useUiStore.setState({ expenseSheet: { open: false } })
    vi.restoreAllMocks()
  })

  it('renders nothing when the sheet is closed', () => {
    useUiStore.setState({ expenseSheet: { open: false } })
    renderSheet()
    expect(screen.queryByText('Add expense')).not.toBeInTheDocument()
  })

  it('rejects a zero/negative amount with an inline error', async () => {
    const user = userEvent.setup()
    useUiStore.setState({ expenseSheet: { open: true } })
    renderSheet()

    await user.type(screen.getByLabelText('Amount'), '0')
    await user.click(screen.getByRole('button', { name: DEFAULT_CATEGORIES[0]!.name }))
    await user.type(screen.getByLabelText('Title'), 'Lunch')
    await user.click(screen.getByRole('button', { name: 'Add expense' }))

    expect(await screen.findByText('Amount must be greater than 0')).toBeInTheDocument()
    expect(useDataStore.getState().expenses).toHaveLength(0)
  })

  it('a future date+time attaches the error to both Date and Time fields', async () => {
    const user = userEvent.setup()
    useUiStore.setState({ expenseSheet: { open: true } })
    renderSheet()

    await fillMinimalValidExpense(user)
    // Push the *time* into the future rather than the date: the date input carries
    // a native `max={today}` attribute, so a future date gets blocked by the
    // browser's own constraint validation before the click's "submit" event is
    // even dispatched — the zod superRefine (and its inline errors) never runs.
    // The time input has no such constraint, so it's the reliable way to exercise
    // the JS-level future-datetime check end to end.
    await user.click(screen.getByRole('button', { name: /more details/i }))
    fireEvent.change(screen.getByLabelText('Time'), { target: { value: '23:59' } })
    await user.click(screen.getByRole('button', { name: 'Add expense' }))

    const errors = await screen.findAllByText("Future dates aren't allowed")
    expect(errors).toHaveLength(2)
    expect(useDataStore.getState().expenses).toHaveLength(0)
  })

  it('submits a non-recurring expense via addExpense and closes', async () => {
    const user = userEvent.setup()
    useUiStore.setState({ expenseSheet: { open: true } })
    renderSheet()

    await fillMinimalValidExpense(user)
    await user.click(screen.getByRole('button', { name: 'Add expense' }))

    const expenses = useDataStore.getState().expenses
    expect(expenses).toHaveLength(1)
    expect(expenses[0]?.title).toBe('Lunch')
    expect(expenses[0]?.categoryId).toBe(DEFAULT_CATEGORIES[0]!.id)
    expect(useUiStore.getState().expenseSheet.open).toBe(false)
  })

  it('regression: recurring toggle creates a rule AND links recurringRuleId back onto the founding expense', async () => {
    const user = userEvent.setup()
    useUiStore.setState({ expenseSheet: { open: true } })
    renderSheet()

    await fillMinimalValidExpense(user)
    await user.click(screen.getByRole('button', { name: /more details/i }))
    await user.click(screen.getByRole('switch', { name: 'Recurring' }))
    await user.click(screen.getByRole('button', { name: 'Add expense' }))

    const { expenses, recurringRules } = useDataStore.getState()
    expect(recurringRules).toHaveLength(1)
    expect(expenses).toHaveLength(1)
    expect(expenses[0]?.recurringRuleId).toBe(recurringRules[0]?.id)
    expect(expenses[0]?.isRecurring).toBe(true)
  })

  // Regression: react-hook-form's `formState` is a lazily-tracked Proxy — a
  // key only reflects live updates once read during render. isDirty used to
  // be read only inside this onOpenChange callback (never during render), so
  // it stayed permanently stale and the sheet closed silently. Fixed by
  // destructuring `{ errors, isDirty }` from formState in the component body.
  it('dismissing a dirty form shows a discard confirmation instead of closing silently', async () => {
    mockReducedMotion(true)
    const user = userEvent.setup()
    useUiStore.setState({ expenseSheet: { open: true } })
    renderSheet()

    await user.type(screen.getByLabelText('Amount'), '499')
    // The header's X button triggers Radix's onOpenChange(false), intercepted by the dirty-form guard.
    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(await screen.findByText('Discard this expense?')).toBeInTheDocument()
    // Sheet itself is still open underneath — nothing was discarded yet.
    expect(useUiStore.getState().expenseSheet.open).toBe(true)
  })

  it('does not show a discard confirmation when dismissing a clean (untouched) form', () => {
    useUiStore.setState({ expenseSheet: { open: true } })
    renderSheet()
    expect(screen.queryByText('Discard this expense?')).not.toBeInTheDocument()
  })

  it('deleted category falls back to reassignment target already handled by the store — form still lists all current categories', () => {
    useUiStore.setState({ expenseSheet: { open: true } })
    useDataStore.setState({ categories: DEFAULT_CATEGORIES })
    renderSheet()
    const fallback = DEFAULT_CATEGORIES.find((c) => c.id === FALLBACK_CATEGORY_ID)
    expect(screen.getByRole('button', { name: fallback!.name })).toBeInTheDocument()
  })

  describe('split bill', () => {
    async function openSplit(user: ReturnType<typeof userEvent.setup>, total: string, people: string) {
      await user.click(screen.getByRole('button', { name: DEFAULT_CATEGORIES[0]!.name }))
      await user.type(screen.getByLabelText('Title'), 'Dinner')
      await user.click(screen.getByRole('button', { name: /more details/i }))
      await user.click(screen.getByRole('switch', { name: 'Split' }))
      fireEvent.change(screen.getByLabelText('Total bill'), { target: { value: total } })
      fireEvent.change(screen.getByLabelText('People'), { target: { value: people } })
    }

    it('computes a readonly share and saves it with a note prefix', async () => {
      const user = userEvent.setup()
      useUiStore.setState({ expenseSheet: { open: true } })
      renderSheet()
      await openSplit(user, '902', '2')
      const amount = screen.getByLabelText('Amount') as HTMLInputElement
      await waitFor(() => expect(amount.value).toBe('451'))
      expect(amount).toHaveAttribute('readonly')
      await user.click(screen.getByRole('button', { name: 'Add expense' }))
      const e = useDataStore.getState().expenses[0]
      expect(e?.amount).toBe(45100)
      expect(e?.note).toBe('Split: ₹902.00 / 2')
    })

    it('keeps the user note after the prefix and rounds the share', async () => {
      const user = userEvent.setup()
      useUiStore.setState({ expenseSheet: { open: true } })
      renderSheet()
      await openSplit(user, '100', '3')
      await user.type(screen.getByLabelText('Note'), 'dinner')
      await user.click(screen.getByRole('button', { name: 'Add expense' }))
      const e = useDataStore.getState().expenses[0]
      expect(e?.amount).toBe(3333)
      expect(e?.note).toBe('Split: ₹100.00 / 3 · dinner')
    })

    it('rejects fewer than 2 people', async () => {
      const user = userEvent.setup()
      useUiStore.setState({ expenseSheet: { open: true } })
      renderSheet()
      await openSplit(user, '100', '1')
      await user.click(screen.getByRole('button', { name: 'Add expense' }))
      expect(await screen.findByText('At least 2 people')).toBeInTheDocument()
      expect(useDataStore.getState().expenses).toHaveLength(0)
    })

    it('prefills split fields when editing and keeps a single prefix on save', async () => {
      const user = userEvent.setup()
      const expense = {
        id: 'x',
        title: 'Dinner',
        amount: 45100,
        categoryId: DEFAULT_CATEGORIES[0]!.id,
        occurredAt: new Date(Date.now() - 3600_000).toISOString(),
        paymentMethod: 'upi' as const,
        note: 'Split: ₹902.00 / 2 · dinner',
        isRecurring: false,
        createdAt: '',
        updatedAt: '',
      }
      useDataStore.setState({ expenses: [expense] })
      useUiStore.setState({ expenseSheet: { open: true, expense } })
      renderSheet()
      expect(await screen.findByRole('switch', { name: 'Split' })).toBeChecked()
      expect(screen.getByLabelText('Total bill')).toHaveValue(902)
      expect(screen.getByLabelText('People')).toHaveValue(2)
      expect(screen.getByLabelText('Note')).toHaveValue('dinner')
      await user.click(screen.getByRole('button', { name: 'Save changes' }))
      const e = useDataStore.getState().expenses[0]
      expect(e?.note).toBe('Split: ₹902.00 / 2 · dinner')
      expect(e?.amount).toBe(45100)
    })
  })
})
