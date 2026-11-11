import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ImportRow } from '@/shared/lib/csvImport'
import { useDataStore, type ExpenseInput } from '@/shared/stores/useDataStore'
import type { Expense } from '@/types'
import { ImportExpensesSheet } from './ImportExpensesSheet'

const input = (title: string, amount: number): ExpenseInput => ({
  title,
  amount,
  categoryId: 'cat-others',
  occurredAt: '2026-06-01T12:00:00.000Z',
  paymentMethod: 'upi',
  isRecurring: false,
})
const raw = { date: '', title: '', amount: '' }
const rows: ImportRow[] = [
  { line: 2, input: input('Lunch', 10000), errors: [], raw },
  { line: 3, errors: ['Missing title', 'Future date'], raw },
  { line: 4, input: input('Taxi', 20000), errors: [], raw },
]

const setup = (r: ImportRow[], onImport = vi.fn()) => {
  render(
    <ImportExpensesSheet open onOpenChange={() => {}} fileName="x.csv" rows={r} currency="INR" onImport={onImport} />,
  )
  return onImport
}

describe('ImportExpensesSheet', () => {
  it('shows counts, total and row errors', () => {
    setup(rows)
    expect(screen.getByText('3 rows · 2 valid · 1 with errors')).toBeInTheDocument()
    expect(screen.getByText('Total ₹300')).toBeInTheDocument()
    expect(screen.getByText('Row 3: Missing title, Future date')).toBeInTheDocument()
  })

  it('imports only valid inputs', async () => {
    const onImport = setup(rows)
    await userEvent.click(screen.getByRole('button', { name: 'Import 2 expenses' }))
    expect(onImport).toHaveBeenCalledWith([rows[0]!.input, rows[2]!.input])
  })

  it('disables import with no valid rows', () => {
    setup([rows[1]!])
    expect(screen.getByRole('button', { name: 'Import 0 expenses' })).toBeDisabled()
  })

  describe('duplicates', () => {
    const existing = (title: string, amount: number): Expense => ({
      ...input(title, amount),
      id: title,
      createdAt: '',
      updatedAt: '',
    })
    afterEach(() => useDataStore.setState({ expenses: [] }))

    it('skips duplicates by default and marks them', async () => {
      useDataStore.setState({ expenses: [existing(' lunch ', 10000)] })
      const onImport = setup(rows)
      expect(screen.getByText('1 already in your expenses')).toBeInTheDocument()
      expect(screen.getByText(/· Duplicate$/)).toBeInTheDocument()
      expect(screen.getByText('Total ₹200')).toBeInTheDocument()
      expect(screen.getByRole('switch', { name: 'Import duplicates too' })).not.toBeChecked()
      await userEvent.click(screen.getByRole('button', { name: 'Import 1 expense' }))
      expect(onImport).toHaveBeenCalledWith([rows[2]!.input])
    })

    it('includes duplicates when the switch is on', async () => {
      useDataStore.setState({ expenses: [existing('Lunch', 10000)] })
      const onImport = setup(rows)
      await userEvent.click(screen.getByRole('switch', { name: 'Import duplicates too' }))
      await userEvent.click(screen.getByRole('button', { name: 'Import 2 expenses' }))
      expect(onImport).toHaveBeenCalledWith([rows[0]!.input, rows[2]!.input])
    })

    it('disables import and says so when everything is already there', async () => {
      useDataStore.setState({ expenses: [existing('Lunch', 10000), existing('Taxi', 20000)] })
      setup(rows)
      expect(screen.getByText('Everything in this file is already in your expenses.')).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Import 0 expenses' })).toBeDisabled()
      await userEvent.click(screen.getByRole('switch', { name: 'Import duplicates too' }))
      expect(screen.getByRole('button', { name: 'Import 2 expenses' })).toBeEnabled()
    })

    it('offers no switch when nothing is a duplicate', () => {
      setup(rows)
      expect(screen.queryByRole('switch')).not.toBeInTheDocument()
      expect(screen.queryByText(/already in your expenses/)).not.toBeInTheDocument()
    })
  })
})
