import { Router } from 'express'
import { z } from 'zod'
import { monthKey, monthRange } from '../lib/budget.js'
import { ok } from '../lib/errors.js'
import { prisma } from '../lib/prisma.js'
import { requireAuth } from '../middleware/auth.js'

const monthSchema = z.string().regex(/^\d{4}-\d{2}$/, 'Expected yyyy-MM')

export const budgetRouter = Router()
budgetRouter.use(requireAuth)

budgetRouter.get('/', async (req, res) => {
  const month = monthSchema.parse(req.query.month ?? monthKey(new Date()))
  const budget = await prisma.budget.findUnique({
    where: { userId_month: { userId: req.userId, month } },
  })
  ok(res, { budget })
})

budgetRouter.put('/', async (req, res) => {
  const input = z
    .object({ month: monthSchema, amount: z.number().int().positive() })
    .parse(req.body)
  const budget = await prisma.budget.upsert({
    where: { userId_month: { userId: req.userId, month: input.month } },
    create: { ...input, userId: req.userId },
    update: { amount: input.amount },
  })
  ok(res, { budget })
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
        _sum: { amount: true },
      })
      const spent = agg._sum.amount ?? 0
      return { month: b.month, amount: b.amount, spent, delta: b.amount - spent }
    }),
  )
  ok(res, { history })
})
