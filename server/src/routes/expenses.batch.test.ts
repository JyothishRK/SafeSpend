import { beforeEach, describe, expect, it, vi } from 'vitest'

const m = vi.hoisted(() => {
  const fn = () => ({
    findMany: vi.fn(),
    findUnique: vi.fn(),
    count: vi.fn(),
    createMany: vi.fn(),
    upsert: vi.fn(),
    updateMany: vi.fn(),
  })
  return {
    prisma: {
      category: fn(),
      expense: fn(),
      recurringRule: fn(),
      budget: fn(),
      $transaction: vi.fn(),
    },
  }
})
vi.mock('../lib/prisma.js', () => ({ prisma: m.prisma }))
vi.mock('../middleware/auth.js', () => ({ requireAuth: (_q: unknown, _r: unknown, n: () => void) => n() }))

import { applyBatch, batchSchema } from './expenses.js'

const U = 'user-1'
const CAT = 'cat-1'
const NON_RETRYABLE =
  /validation|category not found|id conflict|zod|invalid|failed parse|required|aren't allowed|must be|cannot be|unique constraint/i

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
const payload = (n: number, over: Record<string, unknown> = {}) => ({
  id: uid(n),
  amount: 100,
  title: `e${n}`,
  categoryId: CAT,
  occurredAt: '2020-01-01T00:00:00.000Z',
  paymentMethod: 'cash',
  ...over,
})
const exp = (n: number, over: Record<string, unknown> = {}) => ({
  opId: `op${n}`,
  entity: 'expense' as const,
  op: 'create' as const,
  payload: payload(n, over),
  ts: '',
})

beforeEach(() => {
  vi.clearAllMocks()
  m.prisma.category.findMany.mockResolvedValue([{ id: CAT }])
  m.prisma.expense.findMany.mockResolvedValue([])
  m.prisma.recurringRule.findMany.mockResolvedValue([])
  m.prisma.expense.createMany.mockResolvedValue({ count: 0 })
  for (const k of ['expense', 'category', 'recurringRule'] as const) m.prisma[k].count.mockResolvedValue(0)
})

describe('applyBatch', () => {
  it('creates 42 expenses with one preload and one createMany', async () => {
    const ops = Array.from({ length: 42 }, (_, i) => exp(i + 1))
    const res = await applyBatch(U, ops)
    expect(res).toHaveLength(42)
    expect(res.every((r) => r.ok)).toBe(true)
    expect(m.prisma.category.findMany).toHaveBeenCalledTimes(1)
    expect(m.prisma.expense.findMany).toHaveBeenCalledTimes(1)
    expect(m.prisma.expense.createMany).toHaveBeenCalledTimes(1)
    const arg = m.prisma.expense.createMany.mock.calls[0][0]
    expect(arg.data).toHaveLength(42)
    expect(arg.skipDuplicates).toBe(true)
    expect(m.prisma.expense.upsert).not.toHaveBeenCalled()
  })

  it('stamps a server-set syncedAt on every created and updated row', async () => {
    const before = Date.now()
    await applyBatch(U, [exp(1)])
    const created = m.prisma.expense.createMany.mock.calls[0][0].data[0]
    expect(created.syncedAt).toBeInstanceOf(Date)
    expect(created.syncedAt.getTime()).toBeGreaterThanOrEqual(before)

    m.prisma.expense.findMany.mockResolvedValue([
      { id: uid(2), userId: U, updatedAt: new Date('2024-01-01T00:00:00.000Z') },
    ])
    await applyBatch(U, [{ ...exp(2), op: 'update' as const, payload: payload(2, { updatedAt: '2025-01-01T00:00:00.000Z' }) }])
    const updated = m.prisma.expense.upsert.mock.calls[0][0]
    expect(updated.create.syncedAt).toBeInstanceOf(Date)
    expect(updated.update.syncedAt).toBeInstanceOf(Date)
  })

  it('rejects a control character in a title on its own, leaving the rest of the batch intact', async () => {
    const res = await applyBatch(U, [exp(1), exp(2, { title: 'bad\u0000title' }), exp(3)])
    expect(res.map((r) => r.ok)).toEqual([true, false, true])
    expect(res[1].error).toMatch(/validation/i)
    expect(m.prisma.expense.createMany.mock.calls[0][0].data).toHaveLength(2)
  })

  it('allows an occurredAt a few minutes in the future (clock skew)', async () => {
    const soon = new Date(Date.now() + 5 * 60_000).toISOString()
    const res = await applyBatch(U, [exp(1, { occurredAt: soon })])
    expect(res[0].ok).toBe(true)
  })

  it('still rejects an occurredAt well in the future', async () => {
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString()
    const res = await applyBatch(U, [exp(1, { occurredAt: tomorrow })])
    expect(res[0].ok).toBe(false)
    expect(res[0].error).toMatch(NON_RETRYABLE)
  })

  it('rejects unknown category and excludes it from createMany', async () => {
    const res = await applyBatch(U, [exp(1), exp(2, { categoryId: 'nope' })])
    expect(res.map((r) => r.ok)).toEqual([true, false])
    expect(res[1].error).toBe('Category not found')
    expect(m.prisma.expense.createMany.mock.calls[0][0].data).toHaveLength(1)
  })

  it("flags another user's id as id conflict", async () => {
    m.prisma.expense.findMany.mockResolvedValue([{ id: uid(1), userId: 'other', updatedAt: new Date() }])
    const res = await applyBatch(U, [exp(1)])
    expect(res[0]).toMatchObject({ ok: false, error: 'id conflict' })
    expect(m.prisma.expense.createMany).not.toHaveBeenCalled()
  })

  it('upserts own row when newer, skips (still ok) when older', async () => {
    m.prisma.expense.findMany.mockResolvedValue([
      { id: uid(1), userId: U, updatedAt: new Date('2024-01-01T00:00:00.000Z') },
    ])
    const newer = await applyBatch(U, [exp(1, { updatedAt: '2025-01-01T00:00:00.000Z' })])
    expect(newer[0].ok).toBe(true)
    expect(m.prisma.expense.upsert).toHaveBeenCalledTimes(1)
    const older = await applyBatch(U, [exp(1, { updatedAt: '2023-01-01T00:00:00.000Z' })])
    expect(older[0].ok).toBe(true)
    expect(m.prisma.expense.upsert).toHaveBeenCalledTimes(1)
  })

  it('reports invalid payloads as poison errors', async () => {
    const res = await applyBatch(U, [exp(1, { amount: 0 })])
    expect(res[0].ok).toBe(false)
    expect(res[0].error).toMatch(NON_RETRYABLE)
  })

  it('lets an expense use a category created earlier in the batch', async () => {
    const res = await applyBatch(U, [
      {
        opId: 'c',
        entity: 'category',
        op: 'create',
        payload: { id: 'new-cat', name: 'New', icon: 'x', color: 'red' },
        ts: '',
      },
      exp(1, { categoryId: 'new-cat' }),
    ])
    expect(res.map((r) => r.ok)).toEqual([true, true])
  })

  it('flushes creates before a later delete of the same id', async () => {
    const res = await applyBatch(U, [
      exp(1),
      { opId: 'd', entity: 'expense', op: 'delete', payload: { id: uid(1) }, ts: '' },
    ])
    expect(res.map((r) => r.ok)).toEqual([true, true])
    expect(m.prisma.expense.createMany.mock.invocationCallOrder[0]).toBeLessThan(
      m.prisma.expense.updateMany.mock.invocationCallOrder[0],
    )
  })

  it('refreshes expense state after a category delete and rejects the deleted category', async () => {
    m.prisma.category.findMany.mockResolvedValue([{ id: CAT }, { id: 'cat-2' }])
    m.prisma.expense.findMany
      .mockResolvedValueOnce([{ id: uid(1), userId: U, updatedAt: new Date('2025-01-01T00:00:00.000Z') }])
      .mockResolvedValueOnce([{ id: uid(1), userId: U, updatedAt: new Date('2026-01-01T00:00:00.000Z') }])
    const res = await applyBatch(U, [
      { opId: 'cd', entity: 'category', op: 'delete', payload: { id: CAT }, ts: '' },
      { ...exp(1, { categoryId: 'cat-2', updatedAt: '2025-06-01T00:00:00.000Z' }), op: 'update' as const },
      exp(2),
    ])
    expect(m.prisma.expense.findMany).toHaveBeenCalledTimes(2)
    expect(m.prisma.expense.upsert).not.toHaveBeenCalled()
    expect(res[1].ok).toBe(true)
    expect(res[2]).toMatchObject({ ok: false, error: 'Category not found' })
  })

  it('fails only buffered ops when createMany rejects', async () => {
    m.prisma.expense.createMany.mockRejectedValue(new Error('db down'))
    const res = await applyBatch(U, [
      exp(1),
      { opId: 'b', entity: 'budget', op: 'update', payload: { month: '2026-01', amount: 5 }, ts: '' },
      exp(2),
    ])
    expect(res).toEqual([
      { opId: 'op1', ok: false, error: 'failed' },
      { opId: 'b', ok: true },
      { opId: 'op2', ok: false, error: 'failed' },
    ])
  })

  it('keeps results in input order', async () => {
    const res = await applyBatch(U, [exp(1), exp(2, { amount: 0 }), exp(3)])
    expect(res.map((r) => r.opId)).toEqual(['op1', 'op2', 'op3'])
  })
})

describe('batchSchema', () => {
  it('rejects more than 100 operations', () => {
    const operations = Array.from({ length: 101 }, (_, i) => exp(i + 1))
    expect(batchSchema.safeParse({ operations }).success).toBe(false)
    expect(batchSchema.safeParse({ operations: operations.slice(0, 100) }).success).toBe(true)
  })

  it('lets an operation without a payload fail alone', async () => {
    const { payload: _payload, ...empty } = exp(2)
    const { operations } = batchSchema.parse({ operations: [exp(1), empty] })
    const res = await applyBatch(U, operations)
    expect(res.map((r) => r.ok)).toEqual([true, false])
    expect(res[1].error).toMatch(NON_RETRYABLE)
  })

  it('takes ids that are not a standard UUID version', async () => {
    const id = '11111111-1111-1111-1111-111111111111'
    expect(await applyBatch(U, [exp(1, { id })])).toEqual([{ opId: 'op1', ok: true }])
  })
})
