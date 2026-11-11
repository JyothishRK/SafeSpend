import { describe, expect, it } from 'vitest'
import type { Expense } from '@/types'
import { suggestExpenses } from './suggest'

const NOW = new Date('2026-11-11T12:00:00.000Z')
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000).toISOString()

let seq = 0
function exp(title: string, ago: number, overrides: Partial<Expense> = {}): Expense {
  return {
    id: `e${seq++}`,
    amount: 1000,
    title,
    categoryId: 'cat-food',
    occurredAt: daysAgo(ago),
    paymentMethod: 'upi',
    isRecurring: false,
    createdAt: '',
    updatedAt: '',
    ...overrides,
  }
}

const titles = (expenses: Expense[], query: string, limit?: number) =>
  suggestExpenses(expenses, query, limit, NOW).map((s) => s.title)

describe('suggestExpenses', () => {
  it('returns nothing for no expenses or no matches', () => {
    expect(suggestExpenses([], '', 5, NOW)).toEqual([])
    expect(suggestExpenses([], 'x', 5, NOW)).toEqual([])
    expect(titles([exp('Lunch', 1)], 'zzz')).toEqual([])
  })

  it('dedupes by case-insensitive trimmed title and takes fields from the most recent entry', () => {
    const out = suggestExpenses(
      [
        exp('metro recharge', 5, { amount: 5000, categoryId: 'cat-old', paymentMethod: 'cash' }),
        exp('  Metro Recharge ', 1, {
          amount: 7500,
          categoryId: 'cat-transport',
          paymentMethod: 'card',
          merchant: 'DMRC',
        }),
        exp('METRO RECHARGE', 3, { amount: 6000 }),
      ],
      'metro',
      5,
      NOW,
    )
    expect(out).toEqual([
      {
        title: 'Metro Recharge',
        categoryId: 'cat-transport',
        paymentMethod: 'card',
        merchant: 'DMRC',
        amount: 7500,
        count: 3,
        lastUsedAt: daysAgo(1),
      },
    ])
  })

  it('ignores expenses with an empty or whitespace title', () => {
    expect(titles([exp('', 1), exp('   ', 1), exp('Tea', 1)], '')).toEqual(['Tea'])
  })

  it('matches the query case-insensitively, ignoring surrounding whitespace', () => {
    expect(titles([exp('Coffee', 1), exp('Lunch', 1)], '  cOFF ')).toEqual(['Coffee'])
  })

  it('ranks prefix matches before contains matches, even when used less', () => {
    const expenses = [exp('Iced tea', 1), exp('Iced tea', 2), exp('Iced tea', 3), exp('Tea', 9)]
    expect(titles(expenses, 'tea')).toEqual(['Tea', 'Iced tea'])
  })

  it('ranks by count, then recency, within the same match kind', () => {
    const expenses = [
      exp('Lunch A', 1),
      exp('Lunch B', 5),
      exp('Lunch B', 6),
      exp('Lunch C', 3),
    ]
    expect(titles(expenses, 'lunch')).toEqual(['Lunch B', 'Lunch A', 'Lunch C'])
  })

  it('searches all history when a query is given', () => {
    expect(titles([exp('Annual insurance', 300)], 'ann')).toEqual(['Annual insurance'])
  })

  it('empty query: most frequent in the last 60 days, ties by recency', () => {
    const expenses = [
      exp('Old habit', 61),
      exp('Old habit', 62),
      exp('Old habit', 63),
      exp('Chai', 2),
      exp('Chai', 4),
      exp('Auto', 1),
      exp('Bus', 3),
      // Only the in-window use counts toward frequency.
      exp('Rent', 10),
      exp('Rent', 70),
      exp('Rent', 100),
    ]
    const out = suggestExpenses(expenses, '   ', 5, NOW)
    expect(out.map((s) => s.title)).toEqual(['Chai', 'Auto', 'Bus', 'Rent'])
    expect(out.find((s) => s.title === 'Rent')?.count).toBe(1)
  })

  it('respects the limit and defaults to 5', () => {
    const expenses = Array.from({ length: 8 }, (_, i) => exp(`Item ${i}`, i))
    expect(suggestExpenses(expenses, '', undefined, NOW)).toHaveLength(5)
    expect(titles(expenses, 'item', 2)).toEqual(['Item 0', 'Item 1'])
  })

  it('does not mutate its input', () => {
    const expenses = [exp('B', 2), exp('A', 1)]
    const copy = structuredClone(expenses)
    suggestExpenses(expenses, '', 5, NOW)
    expect(expenses).toEqual(copy)
  })
})
