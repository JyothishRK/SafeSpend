import { describe, expect, it } from 'vitest'
import { getCategoryBudgets } from './categoryBudgets'

const ref = new Date('2026-06-15T10:00:00')
const e = (categoryId: string, amount: number, local = '2026-06-10T12:00:00') => ({
  categoryId,
  amount,
  occurredAt: new Date(local).toISOString(),
})

describe('getCategoryBudgets', () => {
  it('sums only the reference month and only categories with a limit', () => {
    const out = getCategoryBudgets(
      [e('food', 10000), e('food', 5000), e('food', 99999, '2026-05-31T23:00:00'), e('fuel', 7000)],
      { food: 50000 },
      ref,
    )
    expect(out).toEqual({ food: { spent: 15000, limit: 50000, ratio: 0.3, status: 'under' } })
  })

  it('warns from 80% and is over only past the limit', () => {
    const status = (spent: number) =>
      getCategoryBudgets([e('food', spent)], { food: 10000 }, ref).food?.status
    expect(status(7999)).toBe('under')
    expect(status(8000)).toBe('warning')
    expect(status(10000)).toBe('warning')
    expect(status(10001)).toBe('over')
  })

  it('lists a limited category with no spending', () => {
    expect(getCategoryBudgets([], { food: 10000 }, ref).food).toEqual({
      spent: 0,
      limit: 10000,
      ratio: 0,
      status: 'under',
    })
  })

  it('tolerates a missing map and non-positive limits', () => {
    expect(getCategoryBudgets([e('food', 1)], undefined, ref)).toEqual({})
    expect(getCategoryBudgets([e('food', 1)], { food: 0 }, ref)).toEqual({})
  })
})
