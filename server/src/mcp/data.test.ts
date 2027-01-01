import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  prisma: {
    expense: { findMany: vi.fn() },
    budget: { findUnique: vi.fn(), findFirst: vi.fn() },
    category: { findMany: vi.fn() },
    user: { findUnique: vi.fn() },
  },
}))
vi.mock('../lib/prisma.js', () => ({ prisma: m.prisma }))

import { getOverview } from './data.js'

const ZONE = 'Asia/Kolkata'
const NOW = new Date('2026-01-15T12:00:00+05:30') // Jan 15 2026, IST

function row(amount: number, occurredAt: string, over: Record<string, unknown> = {}) {
  return {
    id: `e-${occurredAt}`,
    amount,
    mils: 0,
    title: 'Test',
    note: null,
    categoryId: 'cat-1',
    occurredAt: new Date(occurredAt),
    paymentMethod: 'cash',
    ...over,
  }
}

describe('getOverview', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    m.prisma.budget.findUnique.mockResolvedValue({ amount: 310_000, mils: 0 })
    m.prisma.budget.findFirst.mockResolvedValue(null)
    m.prisma.category.findMany.mockResolvedValue([])
    m.prisma.user.findUnique.mockResolvedValue({ currency: 'INR', timeZone: ZONE })
  })

  it('omits saved_so_far when every expense this month is from today — no history to pace against', async () => {
    m.prisma.expense.findMany.mockResolvedValue([row(500, '2026-01-15T08:00:00+05:30')])
    const overview = await getOverview('u1', ZONE, NOW)
    expect(overview).not.toHaveProperty('saved_so_far')
  })

  it('includes saved_so_far once an expense exists from a day before today', async () => {
    m.prisma.expense.findMany.mockResolvedValue([
      row(1000, '2026-01-10T08:00:00+05:30'),
      row(500, '2026-01-15T08:00:00+05:30'),
    ])
    const overview = await getOverview('u1', ZONE, NOW)
    expect(overview).toHaveProperty('saved_so_far')
  })

  it('omits saved_so_far with no expenses at all', async () => {
    m.prisma.expense.findMany.mockResolvedValue([])
    const overview = await getOverview('u1', ZONE, NOW)
    expect(overview).not.toHaveProperty('saved_so_far')
  })
})
