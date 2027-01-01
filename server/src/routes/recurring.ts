import { Router } from 'express'
import { z } from 'zod'
import { CONTROL_CHARS_MESSAGE, idText, noControlChars, uuidText } from '../lib/bounded.js'
import { HttpError, ok } from '../lib/errors.js'
import { dayOfMonthAt, initialNextRun } from '../lib/recurring.js'
import { prisma } from '../lib/prisma.js'
import { assertRoom } from '../lib/quota.js'
import { settingsOf } from '../lib/settings.js'
import { amountFields, storedAmount } from '../lib/storedAmount.js'
import { requireAuth } from '../middleware/auth.js'

const ruleFields = z.object({
  ...amountFields,
  title: z.string().trim().min(1).max(120).refine(noControlChars, CONTROL_CHARS_MESSAGE),
  note: z.string().max(500).refine(noControlChars, CONTROL_CHARS_MESSAGE).nullish(),
  categoryId: idText,
  paymentMethod: z.enum(['cash', 'upi', 'card', 'netbanking', 'wallet', 'other']),
  merchant: z.string().max(120).refine(noControlChars, CONTROL_CHARS_MESSAGE).nullish(),
  frequency: z.enum(['daily', 'weekly', 'monthly']),
  interval: z.number().int().min(1).max(12),
  dayOfWeek: z.number().int().min(0).max(6).optional(),
  dayOfMonth: z.number().int().min(1).max(31).optional(),
})
export const ruleBody = ruleFields.extend({ interval: ruleFields.shape.interval.default(1) })
/** Without the default: zod fills defaults in even when a field is optional, so an edit would reset the interval. */
export const rulePatch = ruleFields.partial()

async function assertCategory(userId: string, categoryId: string) {
  const cat = await prisma.category.findUnique({
    where: { userId_id: { userId, id: categoryId } },
  })
  if (!cat || cat.deletedAt) {
    throw new HttpError('VALIDATION_ERROR', 'Category not found', [
      { field: 'categoryId', message: 'Category not found' },
    ])
  }
}

export const recurringRouter = Router()
recurringRouter.use(requireAuth)

recurringRouter.get('/', async (req, res) => {
  const rules = await prisma.recurringRule.findMany({
    where: { userId: req.userId, deletedAt: null },
    orderBy: { nextRunAt: 'asc' },
  })
  ok(res, { rules })
})

// Idempotent when the client supplies its own id: replaying a create returns
// the stored rule, matching POST /expenses so offline callers can retry safely.
recurringRouter.post('/', async (req, res) => {
  const { amount, thousandths, ...input } = ruleBody.extend({ id: uuidText.optional() }).parse(req.body)
  if (input.id) {
    const existing = await prisma.recurringRule.findUnique({ where: { id: input.id } })
    if (existing) {
      if (existing.userId !== req.userId) throw new HttpError('CONFLICT', 'Id already in use')
      ok(res, { rule: existing })
      return
    }
  }
  await assertCategory(req.userId, input.categoryId)
  await assertRoom(req.userId, 'recurringRule')
  const nextRunAt = initialNextRun(
    input.frequency,
    input.interval,
    input.dayOfWeek,
    input.dayOfMonth,
  )
  const rule = await prisma.recurringRule.create({
    data: {
      userId: req.userId,
      ...input,
      ...storedAmount({ amount, thousandths }),
      note: input.note ?? null,
      merchant: input.merchant ?? null,
      dayOfMonth:
        input.dayOfMonth ??
        (input.frequency === 'monthly' ? dayOfMonthAt(new Date(), (await settingsOf(req.userId)).timeZone) : null),
      nextRunAt,
      syncedAt: new Date(),
    },
  })
  ok(res, { rule }, 201)
})

recurringRouter.put('/:id', async (req, res) => {
  const { amount, thousandths, ...input } = rulePatch.parse(req.body)
  const existing = await prisma.recurringRule.findFirst({
    where: { id: req.params.id, userId: req.userId, deletedAt: null },
  })
  if (!existing) throw new HttpError('NOT_FOUND', 'Recurring rule not found')
  if (input.categoryId) await assertCategory(req.userId, input.categoryId)
  const rule = await prisma.recurringRule.update({
    where: { id: existing.id },
    data: {
      ...input,
      ...(amount !== undefined && storedAmount({ amount, thousandths }, existing)),
      note: input.note === undefined ? undefined : (input.note ?? null),
      merchant: input.merchant === undefined ? undefined : (input.merchant ?? null),
      syncedAt: new Date(),
    },
  })
  ok(res, { rule })
})

recurringRouter.delete('/:id', async (req, res) => {
  const existing = await prisma.recurringRule.findFirst({
    where: { id: req.params.id, userId: req.userId, deletedAt: null },
  })
  if (!existing) throw new HttpError('NOT_FOUND', 'Recurring rule not found')
  await prisma.recurringRule.update({
    where: { id: existing.id },
    data: { deletedAt: new Date(), active: false, syncedAt: new Date() },
  })
  res.status(204).end()
})

recurringRouter.post('/:id/pause', async (req, res) => {
  const existing = await prisma.recurringRule.findFirst({
    where: { id: req.params.id, userId: req.userId, deletedAt: null },
  })
  if (!existing) throw new HttpError('NOT_FOUND', 'Recurring rule not found')
  const rule = await prisma.recurringRule.update({
    where: { id: existing.id },
    data: { active: false, syncedAt: new Date() },
  })
  ok(res, { rule })
})

recurringRouter.post('/:id/resume', async (req, res) => {
  const existing = await prisma.recurringRule.findFirst({
    where: { id: req.params.id, userId: req.userId, deletedAt: null },
  })
  if (!existing) throw new HttpError('NOT_FOUND', 'Recurring rule not found')
  const rule = await prisma.recurringRule.update({
    where: { id: existing.id },
    data: { active: true, syncedAt: new Date() },
  })
  ok(res, { rule })
})
