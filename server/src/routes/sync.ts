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

/**
 * Expenses and recurring rules are matched against `syncedAt` (server-stamped write time), not `updatedAt`
 * (client-set, for LWW), and with a few seconds of slack: a row saved just before `since`, by a request
 * whose clock ran a little behind this one, must still come back on the next pull.
 */
const SYNC_OVERLAP_MS = 5_000

syncRouter.get('/', async (req, res) => {
  const since = z.string().datetime().optional().parse(req.query.since || undefined)
  const sinceDate = since ? new Date(since) : undefined
  const changedSince = sinceDate ? { updatedAt: { gt: sinceDate } } : {}
  const syncedSince = sinceDate ? { syncedAt: { gt: new Date(sinceDate.getTime() - SYNC_OVERLAP_MS) } } : {}

  // Taken before reading, with some overlap, so that a row another client (such as Claude) saves during
  // this pull comes with the next one. Clients merge by id, so a row that comes twice does no harm.
  const serverTime = new Date(Date.now() - 5_000).toISOString()
  const [expenses, categories, budgets, recurringRules, settings] = await Promise.all([
    prisma.expense.findMany({ where: { userId: req.userId, ...syncedSince } }),
    prisma.category.findMany({ where: { userId: req.userId, ...changedSince } }),
    prisma.budget.findMany({ where: { userId: req.userId, ...changedSince } }),
    prisma.recurringRule.findMany({ where: { userId: req.userId, ...syncedSince } }),
    prisma.user.findUnique({ where: { id: req.userId }, select: { currency: true } }),
  ])
  ok(res, { expenses, categories, budgets, recurringRules, settings, serverTime })
})
