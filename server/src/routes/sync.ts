import { Router } from 'express'
import { z } from 'zod'
import { ok } from '../lib/errors.js'
import { prisma } from '../lib/prisma.js'
import { requireAuth } from '../middleware/auth.js'

/**
 * Delta pull: every row (including soft-deleted) changed since `since`.
 * Clients push their outbox first (POST /expenses/batch), then pull.
 */
export const syncRouter = Router()
syncRouter.use(requireAuth)

syncRouter.get('/', async (req, res) => {
  const since = z.string().datetime().optional().parse(req.query.since || undefined)
  const changedSince = since ? { updatedAt: { gt: new Date(since) } } : {}

  const [expenses, categories, budgets, recurringRules] = await Promise.all([
    prisma.expense.findMany({ where: { userId: req.userId, ...changedSince } }),
    prisma.category.findMany({ where: { userId: req.userId, ...changedSince } }),
    prisma.budget.findMany({ where: { userId: req.userId, ...changedSince } }),
    prisma.recurringRule.findMany({ where: { userId: req.userId, ...changedSince } }),
  ])
  ok(res, { expenses, categories, budgets, recurringRules, serverTime: new Date().toISOString() })
})
