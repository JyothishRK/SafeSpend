import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PaceHero } from './PaceHero'

describe('PaceHero', () => {
  it('reads as ahead of pace, with a signed amount', () => {
    render(<PaceHero savings={120000} spentMonth={500000} currency="INR" dateLabel="Friday, 25 September" />)
    expect(screen.getByText('Ahead of pace')).toBeInTheDocument()
    expect(screen.getByText('+₹1,200')).toBeInTheDocument()
    expect(screen.getByText('Friday, 25 September')).toBeInTheDocument()
  })

  it('reads as behind pace when the pace is negative', () => {
    render(<PaceHero savings={-80000} spentMonth={500000} currency="INR" dateLabel="September 2026" />)
    expect(screen.getByText('Behind pace')).toBeInTheDocument()
    expect(screen.getByText('-₹800')).toBeInTheDocument()
  })

  it('falls back to the month total when there is no budget to pace against', () => {
    render(<PaceHero spentMonth={500000} currency="INR" dateLabel="September 2026" />)
    expect(screen.getByText('Spent this month')).toBeInTheDocument()
    expect(screen.getByText('₹5,000')).toBeInTheDocument()
    expect(screen.getByText(/Set a budget/)).toBeInTheDocument()
  })

  it('shows the spend change as an absolute percentage, labelled up or down', () => {
    const { rerender } = render(
      <PaceHero
        savings={0}
        spentMonth={0}
        currency="INR"
        dateLabel="September 2026"
        spendChangePct={-18.4}
      />,
    )
    expect(screen.getByText('18%')).toBeInTheDocument()
    expect(screen.getByText(/spending down vs last month/)).toBeInTheDocument()

    rerender(
      <PaceHero
        savings={0}
        spentMonth={0}
        currency="INR"
        dateLabel="September 2026"
        spendChangePct={42}
      />,
    )
    expect(screen.getByText('42%')).toBeInTheDocument()
    expect(screen.getByText(/spending up vs last month/)).toBeInTheDocument()
  })

  it('omits the change pill when there is no previous month to compare against', () => {
    render(<PaceHero savings={0} spentMonth={0} currency="INR" dateLabel="September 2026" />)
    expect(screen.queryByText('%', { exact: false })).not.toBeInTheDocument()
  })
})
