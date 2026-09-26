import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { StatsRow } from './StatsRow'

describe('StatsRow', () => {
  it('renders a card per stat, in order', () => {
    render(
      <StatsRow
        items={[
          { label: 'Net', value: '+₹1,200', tone: 'positive' },
          { label: 'Forecast', value: '₹18,400' },
          { label: 'Expenses', value: '₹9,300' },
        ]}
      />,
    )
    expect(screen.getByText('Net')).toBeInTheDocument()
    expect(screen.getByText('+₹1,200')).toBeInTheDocument()
    expect(screen.getByText('Forecast')).toBeInTheDocument()
    expect(screen.getByText('Expenses')).toBeInTheDocument()
  })

  it('tones the value by sign', () => {
    render(
      <StatsRow
        items={[
          { label: 'Net', value: '-₹800', tone: 'negative' },
          { label: 'Expenses', value: '₹9,300' },
        ]}
      />,
    )
    expect(screen.getByText('-₹800')).toHaveClass('text-destructive')
    expect(screen.getByText('₹9,300')).not.toHaveClass('text-destructive')
  })

  it('uses a 3-column grid without horizontal scroll', () => {
    const { container } = render(
      <StatsRow
        items={[
          { label: 'Net', value: '+₹1,200' },
          { label: 'Forecast', value: '₹18,400' },
          { label: 'Expenses', value: '₹9,300' },
        ]}
      />,
    )
    const row = screen.getByRole('region', { name: 'Month stats' })
    expect(row).toHaveClass('grid-cols-3')
    expect(row).not.toHaveClass('overflow-x-auto')
    expect(container.querySelector('.min-w-\\[8\\.5rem\\]')).toBeNull()
  })
})
