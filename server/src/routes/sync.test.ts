import type { AddressInfo } from 'node:net'
import express from 'express'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => ({
  prisma: {
    expense: { findMany: vi.fn().mockResolvedValue([]) },
    category: { findMany: vi.fn().mockResolvedValue([]) },
    budget: { findMany: vi.fn().mockResolvedValue([]) },
    recurringRule: { findMany: vi.fn().mockResolvedValue([]) },
    user: { findUnique: vi.fn().mockResolvedValue({ currency: 'INR' }) },
  },
}))
vi.mock('../lib/prisma.js', () => ({ prisma: m.prisma }))
vi.mock('../middleware/auth.js', () => ({
  requireAuth: (req: express.Request & { userId?: string }, _res: unknown, next: () => void) => {
    req.userId = 'user-1'
    next()
  },
}))

const { syncRouter } = await import('./sync.js')

let server: ReturnType<ReturnType<typeof express>['listen']>
let base: string

beforeAll(async () => {
  const app = express()
  app.use('/sync', syncRouter)
  server = app.listen(0)
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/sync`
})
afterAll(() => server.close())
beforeEach(() => vi.clearAllMocks())

describe('GET /sync', () => {
  it('filters expenses and recurring rules on syncedAt, not updatedAt', async () => {
    m.prisma.expense.findMany.mockResolvedValue([])
    m.prisma.recurringRule.findMany.mockResolvedValue([])
    const since = '2026-01-01T00:00:00.000Z'
    const res = await fetch(`${base}?since=${encodeURIComponent(since)}`)
    expect(res.status).toBe(200)

    const expenseWhere = m.prisma.expense.findMany.mock.calls[0][0].where
    expect(expenseWhere.syncedAt.gt.getTime()).toBeLessThan(new Date(since).getTime())
    expect(expenseWhere.updatedAt).toBeUndefined()

    const ruleWhere = m.prisma.recurringRule.findMany.mock.calls[0][0].where
    expect(ruleWhere.syncedAt.gt.getTime()).toBeLessThan(new Date(since).getTime())
    expect(ruleWhere.updatedAt).toBeUndefined()

    // Categories and budgets are unaffected by this fix — still keyed on updatedAt.
    const categoryWhere = m.prisma.category.findMany.mock.calls[0][0].where
    expect(categoryWhere.updatedAt.gt.toISOString()).toBe(since)
  })

  it('gives a few seconds of overlap so a row synced just before `since` is not missed', async () => {
    const since = '2026-01-01T00:10:00.000Z'
    await fetch(`${base}?since=${encodeURIComponent(since)}`)
    const expenseWhere = m.prisma.expense.findMany.mock.calls[0][0].where
    const overlapMs = new Date(since).getTime() - expenseWhere.syncedAt.gt.getTime()
    expect(overlapMs).toBeGreaterThan(0)
    expect(overlapMs).toBeLessThanOrEqual(10_000)
  })

  it('pulls everything (no filter) when `since` is absent', async () => {
    await fetch(base)
    expect(m.prisma.expense.findMany.mock.calls[0][0].where.syncedAt).toBeUndefined()
  })
})
