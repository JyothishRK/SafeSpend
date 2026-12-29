import { beforeEach, describe, expect, it, vi } from 'vitest'

type Rule = { id: string; userId: string; categoryId: string; nextRunAt: Date; active: boolean; frequency: string; interval: number }
const db = vi.hoisted(() => ({ rules: [] as Rule[], created: [] as string[], broken: '' }))

vi.mock('../env.js', () => ({ env: { timeZone: 'Asia/Kolkata' } }))
vi.mock('../lib/prisma.js', () => ({
  prisma: {
    recurringRule: {
      findMany: async ({ where, take }: { where: { nextRunAt: { lte: Date }; id: { notIn: string[] } }; take: number }) =>
        db.rules
          .filter((r) => r.active && r.nextRunAt <= where.nextRunAt.lte && !where.id.notIn.includes(r.id))
          .sort((a, b) => +a.nextRunAt - +b.nextRunAt)
          .slice(0, take)
          .map((r) => ({ ...r, user: { timeZone: null } })),
      update: async ({ where, data }: { where: { id: string }; data: Partial<Rule> }) => Object.assign(db.rules.find((r) => r.id === where.id)!, data),
    },
    category: { findUnique: async ({ where }: { where: { userId_id: { userId: string; id: string } } }) => (where.userId_id.id === 'gone' || where.userId_id.userId === 'other' ? null : { deletedAt: null }) },
    expense: {
      create: async ({ data }: { data: { recurringRuleId: string } }) => {
        if (data.recurringRuleId === db.broken) throw new Error('no')
        db.created.push(data.recurringRuleId)
      },
    },
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
  },
}))
const { processRecurringRules } = await import('./recurring.js')

const hoursAgo = (n: number) => new Date(Date.now() - n * 3_600_000)
const rule = (id: string, over: Partial<Rule> = {}): Rule => ({ id, userId: 'u', categoryId: 'food', nextRunAt: hoursAgo(1), active: true, frequency: 'monthly', interval: 1, ...over })

describe('processRecurringRules', () => {
  beforeEach(() => Object.assign(db, { rules: [], created: [], broken: '' }))

  it("is not held up by hundreds of another user's rules without a category", async () => {
    db.rules = [...Array.from({ length: 300 }, (_, i) => rule(`x${i}`, { userId: 'other', categoryId: 'gone', nextRunAt: hoursAgo(50) })), rule('mine')]
    await processRecurringRules()
    await processRecurringRules()
    expect(db.created).toEqual(['mine'])
  })
  it('moves a rule whose category was deleted to Others', async () => {
    db.rules = [rule('orphan', { categoryId: 'gone' })]
    expect(await processRecurringRules()).toBe(1)
    expect(db.rules[0]).toMatchObject({ active: true, categoryId: 'cat-others' })
  })
  it('skips what was missed long ago', async () => {
    db.rules = [rule('old', { frequency: 'weekly', nextRunAt: hoursAgo(24 * 365) })]
    const made = await processRecurringRules()
    expect(made).toBeGreaterThanOrEqual(8)
    expect(made).toBeLessThanOrEqual(9)
  })
  it('records each missed occurrence, and goes on after a rule that fails', async () => {
    db.rules = [rule('bad', { nextRunAt: hoursAgo(90) }), rule('daily', { frequency: 'daily', nextRunAt: hoursAgo(49) })]
    db.broken = 'bad'
    expect(await processRecurringRules()).toBe(3)
    expect(db.created).toEqual(['daily', 'daily', 'daily'])
  })
})
