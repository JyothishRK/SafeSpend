import { beforeEach, describe, expect, it, vi } from 'vitest'
import { dayKey } from '../lib/zonedTime.js'

type Rule = { id: string; userId: string; categoryId: string; nextRunAt: Date; active: boolean; frequency: string; interval: number; updatedAt: Date }
const db = vi.hoisted(() => ({ rules: [] as Rule[], created: [] as string[], ids: new Set<string>(), earlier: [] as string[], broken: '', meanwhile: () => {} }))

vi.mock('../env.js', () => ({ env: { timeZone: 'Asia/Kolkata' } }))
vi.mock('../lib/prisma.js', () => ({
  prisma: {
    recurringRule: {
      findMany: async ({ where, take }: { where: { nextRunAt: { gte: Date; lte: Date }; id: { notIn: string[] }; userId: { notIn: string[] } }; take: number }) =>
        db.rules
          .filter((r) => r.active && r.nextRunAt >= where.nextRunAt.gte && r.nextRunAt <= where.nextRunAt.lte && !where.id.notIn.includes(r.id) && !where.userId.notIn.includes(r.userId))
          .sort((a, b) => +a.nextRunAt - +b.nextRunAt)
          .slice(0, take)
          .map((r) => ({ ...r, user: { timeZone: null } })),
      updateMany: async ({ where, data }: { where: { id: string; nextRunAt: Date; updatedAt: Date }; data: Partial<Rule> }) => {
        const found = db.rules.filter((r) => r.id === where.id && +r.nextRunAt === +where.nextRunAt && +r.updatedAt === +where.updatedAt)
        for (const r of found) Object.assign(r, data, { updatedAt: new Date(+r.updatedAt + 1) })
        return { count: found.length }
      },
    },
    category: { findUnique: async ({ where }: { where: { userId_id: { userId: string; id: string } } }) => (where.userId_id.id === 'gone' || where.userId_id.userId === 'other' ? null : { deletedAt: null }) },
    expense: {
      findFirst: async ({ where }: { where: { recurringRuleId: string; occurredAt: Date } }) => {
        db.meanwhile()
        return db.earlier.includes(`${where.recurringRuleId} ${+where.occurredAt}`) ? { id: 'x' } : null
      },
      createMany: async ({ data: [row] }: { data: [{ id: string; recurringRuleId: string }] }) => {
        if (row.recurringRuleId === db.broken) throw new Error('no')
        if (db.ids.has(row.id)) return { count: 0 }
        db.ids.add(row.id)
        db.created.push(row.recurringRuleId)
        return { count: 1 }
      },
    },
    $transaction: async (ops: Promise<unknown>[]) => Promise.all(ops),
  },
}))
const { processRecurringRules } = await import('./recurring.js')

const hoursAgo = (n: number) => new Date(Date.now() - n * 3_600_000)
const rule = (id: string, over: Partial<Rule> = {}): Rule => ({ id, userId: 'u', categoryId: 'food', nextRunAt: hoursAgo(1), active: true, frequency: 'monthly', interval: 1, updatedAt: hoursAgo(5), ...over })

describe('processRecurringRules', () => {
  beforeEach(() => Object.assign(db, { rules: [], created: [], ids: new Set(), earlier: [], broken: '', meanwhile: () => {} }))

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
  it('is not held up by rules dated centuries ago', async () => {
    db.rules = [rule('ancient', { frequency: 'daily', nextRunAt: new Date('0001-01-01T09:00:00Z') }), rule('early', { frequency: 'daily', nextRunAt: new Date('2000-01-01T09:00:00Z') }), rule('mine')]
    const start = performance.now()
    await processRecurringRules()
    expect(performance.now() - start).toBeLessThan(1000)
    expect(db.created).toContain('mine')
    expect(db.created).not.toContain('ancient')
  })
  it("does not let some accounts' many rules use up the run", async () => {
    const many = Array.from({ length: 30 * 200 }, (_, i) => rule(`m${i}`, { userId: `busy${i % 30}`, frequency: 'daily', nextRunAt: hoursAgo(24 * 60) }))
    db.rules = [...many, rule('mine')]
    await processRecurringRules()
    expect(db.created).toContain('mine')
  })
  it('saves the day of the month with a rule that has none', async () => {
    db.rules = [rule('web', { nextRunAt: hoursAgo(1) })]
    await processRecurringRules()
    expect(db.rules[0]).toHaveProperty('dayOfMonth', Number(dayKey(hoursAgo(1), 'Asia/Kolkata').slice(8)))
  })
  it('records each missed occurrence, and goes on after a rule that fails', async () => {
    db.rules = [rule('bad', { nextRunAt: hoursAgo(90) }), rule('daily', { frequency: 'daily', nextRunAt: hoursAgo(49) })]
    db.broken = 'bad'
    expect(await processRecurringRules()).toBe(3)
    expect(db.created).toEqual(['daily', 'daily', 'daily'])
  })
  it('records an occurrence once when two servers run at the same time', async () => {
    db.rules = Array.from({ length: 20 }, (_, i) => rule(`r${i}`))
    const counts = await Promise.all([processRecurringRules(), processRecurringRules()])
    expect(counts[0] + counts[1]).toBe(20)
    expect(db.created).toHaveLength(20)
  })
  it('does not record a date again after an edit puts the rule back to it, and moves on', async () => {
    db.rules = [rule('edited')]
    const { nextRunAt } = db.rules[0]!
    await processRecurringRules()
    const next = db.rules[0]!.nextRunAt
    db.rules[0]!.nextRunAt = nextRunAt
    expect(await processRecurringRules()).toBe(0)
    expect(db.created).toHaveLength(1)
    expect(db.rules[0]!.nextRunAt).toEqual(next)
  })
  it('does not record a date again that has an expense from before, and moves on', async () => {
    db.rules = [rule('old')]
    db.earlier = [`old ${+db.rules[0]!.nextRunAt}`]
    expect(await processRecurringRules()).toBe(0)
    expect(+db.rules[0]!.nextRunAt).toBeGreaterThan(Date.now())
  })
  it('keeps an edit made while it runs', async () => {
    db.rules = [rule('edited', { frequency: 'daily' })]
    db.meanwhile = () => {
      db.meanwhile = () => {}
      Object.assign(db.rules[0]!, { interval: 3, updatedAt: new Date() })
    }
    const due = db.rules[0]!.nextRunAt
    expect(await processRecurringRules()).toBe(1)
    expect(+db.rules[0]!.nextRunAt).toBe(+due + 3 * 86_400_000)
  })
})
