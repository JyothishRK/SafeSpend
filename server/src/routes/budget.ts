import { Router } from 'express'
import { z } from 'zod'
import { tidy, type WireAmount } from '../lib/amount.js'
import { monthKey, monthRange } from '../lib/budget.js'
import { ok } from '../lib/errors.js'
import { prisma } from '../lib/prisma.js'
import { amountFields, exact, storedAmount, summed } from '../lib/storedAmount.js'
import { requireAuth } from '../middleware/auth.js'

const monthSchema = z.string().regex(/^\d{4}-\d{2}$/, 'Expected yyyy-MM')

/**
 * The month's budget. In a month that has none yet, the last earlier amount holds, as in the app
 * (carryBudgetForward in src/app/App.tsx), so that a widget or Claude is right before the app is opened.
 */
export async function budgetFor(userId: string, month: string) {
  const own = await prisma.budget.findUnique({ where: { userId_month: { userId, month } } })
  if (own) return own
  const earlier = await prisma.budget.findFirst({
    where: { userId, month: { lt: month } },
    orderBy: { month: 'desc' },
  })
  return earlier && { ...earlier, month }
}

/** The app, as every version sends it. */
export async function saveBudget(userId: string, { month, ...wire }: WireAmount & { month: string }) {
  const where = { userId_month: { userId, month } }
  const before = wire.thousandths === undefined ? await prisma.budget.findUnique({ where }) : null
  const amount = storedAmount(wire, before)
  return prisma.budget.upsert({ where, create: { ...amount, month, userId }, update: amount })
}

export const budgetRouter = Router()
budgetRouter.use(requireAuth)

budgetRouter.get('/', async (req, res) => {
  const month = monthSchema.parse(req.query.month ?? monthKey(new Date()))
  ok(res, { budget: await budgetFor(req.userId, month) })
})

budgetRouter.put('/', async (req, res) => {
  const input = z
    .object({ month: monthSchema, ...amountFields })
    .parse(req.body)
  ok(res, { budget: await saveBudget(req.userId, input) })
})

budgetRouter.get('/history', async (req, res) => {
  const budgets = await prisma.budget.findMany({
    where: { userId: req.userId },
    orderBy: { month: 'desc' },
    take: 24,
  })
  const history = await Promise.all(
    budgets.map(async (b) => {
      const { start, end } = monthRange(new Date(`${b.month}-01T00:00:00`))
      const agg = await prisma.expense.aggregate({
        where: { userId: req.userId, deletedAt: null, occurredAt: { gte: start, lte: end } },
        _sum: { amount: true, mils: true },
      })
      const spent = summed(agg._sum)
      return { month: b.month, amount: exact(b), spent, delta: tidy(exact(b) - spent) }
    }),
  )
  ok(res, { history })
})
