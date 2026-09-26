import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import { HistoryCard } from './HistoryCard'

function renderCard(count: number, spark: number[] = [1, 4, 2]) {
  render(
    <MemoryRouter>
      <HistoryCard count={count} spark={spark} />
    </MemoryRouter>,
  )
}

describe('HistoryCard', () => {
  it('links to the calendar', () => {
    renderCard(12)
    expect(screen.getByRole('link', { name: /History/ })).toHaveAttribute('href', '/calendar')
  })

  it('pluralises the expense count', () => {
    renderCard(12)
    expect(screen.getByText('12')).toBeInTheDocument()
    expect(screen.getByText('expenses')).toBeInTheDocument()
  })

  it('uses the singular for a single expense', () => {
    renderCard(1)
    expect(screen.getByText('expense')).toBeInTheDocument()
  })
})
