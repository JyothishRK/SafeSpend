import { Router } from 'express'
import { z } from 'zod'
import { FALLBACK_CATEGORY_ID } from '../lib/defaultCategories.js'
import { HttpError, ok } from '../lib/errors.js'
import { prisma } from '../lib/prisma.js'
import { requireAuth } from '../middleware/auth.js'

const expenseBody = z.object({
  id: z.string().uuid(),
  amount: z.number().int().positive('Amount must be greater than 0'),
  title: z.string().trim().min(1).max(120),
  note: z.string().max(500).nullish(),
  categoryId: z.string().min(1),
  occurredAt: z
    .string()
    .datetime()
    .refine((v) => new Date(v) <= new Date(), "Future dates aren't allowed"),
  paymentMethod: z.enum(['cash', 'upi', 'card', 'netbanking', 'wallet', 'other']),
  merchant: z.string().max(120).nullish(),
  location: z.string().max(120).nullish(),
  isRecurring: z.boolean().default(false),
  recurringRuleId: z.string().nullish(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
})

const listQuery = z.object({
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  categoryId: z.string().optional(),
  paymentMethod: z.string().optional(),
  minAmount: z.coerce.number().int().optional(),
  maxAmount: z.coerce.number().int().optional(),
  q: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})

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

function toRow(userId: string, e: z.infer<typeof expenseBody>) {
  return {
    id: e.id,
    userId,
    amount: e.amount,
    title: e.title,
    note: e.note ?? null,
    categoryId: e.categoryId,
    occurredAt: new Date(e.occurredAt),
    paymentMethod: e.paymentMethod,
    merchant: e.merchant ?? null,
    location: e.location ?? null,
    isRecurring: e.isRecurring,
    recurringRuleId: e.recurringRuleId ?? null,
    // Keep the client's edit timestamp so LWW compares like for like on replay.
    ...(e.updatedAt && { updatedAt: new Date(e.updatedAt) }),
  }
}

export const expensesRouter = Router()
expensesRouter.use(requireAuth)

expensesRouter.get('/', async (req, res) => {
  const q = listQuery.parse(req.query)
  const where = {
    userId: req.userId,
    deletedAt: null,
    ...(q.categoryId && { categoryId: q.categoryId }),
    ...(q.paymentMethod && { paymentMethod: q.paymentMethod }),
    ...((q.minAmount !== undefined || q.maxAmount !== undefined) && {
      amount: { gte: q.minAmount, lte: q.maxAmount },
    }),
    ...((q.from || q.to) && {
      occurredAt: {
        ...(q.from && { gte: new Date(q.from) }),
        ...(q.to && { lte: new Date(`${q.to}T23:59:59.999Z`) }),
      },
    }),
    ...(q.q && {
      OR: [
        { title: { contains: q.q } },
        { note: { contains: q.q } },
        { merchant: { contains: q.q } },
        { location: { contains: q.q } },
      ],
    }),
  }
  const rows = await prisma.expense.findMany({
    where,
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    take: q.limit + 1,
    ...(q.cursor && { cursor: { id: q.cursor }, skip: 1 }),
  })
  const hasMore = rows.length > q.limit
  const page = hasMore ? rows.slice(0, q.limit) : rows
  ok(res, { expenses: page }, 200, { nextCursor: hasMore ? page.at(-1)?.id : null })
})

// Idempotent on client-generated id: replaying a create returns the stored row.
expensesRouter.post('/', async (req, res) => {
  const input = expenseBody.parse(req.body)
  const existing = await prisma.expense.findUnique({ where: { id: input.id } })
  if (existing) {
    if (existing.userId !== req.userId) throw new HttpError('CONFLICT', 'Id already in use')
    ok(res, { expense: existing })
    return
  }
  await assertCategory(req.userId, input.categoryId)
  const expense = await prisma.expense.create({ data: toRow(req.userId, input) })
  ok(res, { expense }, 201)
})

/**
 * Offline outbox replay (docs/02 §Sync). Ops are applied in order; each op
 * reports its own outcome so one poisoned op doesn't block the queue.
 */
const batchSchema = z.object({
  operations: z.array(
    z.object({
      opId: z.string(),
      entity: z.enum(['expense', 'category', 'budget', 'recurringRule']),
      op: z.enum(['create', 'update', 'delete']),
      payload: z.unknown(),
      ts: z.string(),
    }),
  ),
})

const categoryPayload = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1).max(24),
  icon: z.string(),
  color: z.string(),
  isDefault: z.boolean().optional(),
  sortOrder: z.number().optional(),
})

const budgetPayload = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  amount: z.number().int().positive(),
})

const recurringPayload = z.object({
  id: z.string().uuid(),
  amount: z.number().int().positive('Amount must be greater than 0'),
  title: z.string().trim().min(1).max(120),
  note: z.string().max(500).nullish(),
  categoryId: z.string().min(1),
  paymentMethod: z.enum(['cash', 'upi', 'card', 'netbanking', 'wallet', 'other']),
  merchant: z.string().max(120).nullish(),
  frequency: z.enum(['daily', 'weekly', 'monthly']),
  interval: z.number().int().min(1).max(12).default(1),
  dayOfWeek: z.number().int().min(0).max(6).nullish(),
  dayOfMonth: z.number().int().min(1).max(31).nullish(),
  nextRunAt: z.string().datetime(),
  lastRunAt: z.string().datetime().nullish(),
  active: z.boolean().default(true),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
})

function toRuleRow(userId: string, r: z.infer<typeof recurringPayload>) {
  return {
    id: r.id,
    userId,
    amount: r.amount,
    title: r.title,
    note: r.note ?? null,
    categoryId: r.categoryId,
    paymentMethod: r.paymentMethod,
    merchant: r.merchant ?? null,
    frequency: r.frequency,
    interval: r.interval,
    dayOfWeek: r.dayOfWeek ?? null,
    dayOfMonth: r.dayOfMonth ?? null,
    nextRunAt: new Date(r.nextRunAt),
    lastRunAt: r.lastRunAt ? new Date(r.lastRunAt) : null,
    active: r.active,
    ...(r.updatedAt && { updatedAt: new Date(r.updatedAt) }),
  }
}

expensesRouter.post('/batch', async (req, res) => {
  const { operations } = batchSchema.parse(req.body)
  const userId = req.userId
  const results: { opId: string; ok: boolean; error?: string }[] = []

  for (const op of operations) {
    try {
      if (op.entity === 'expense') {
        if (op.op === 'delete') {
          const { id } = z.object({ id: z.string() }).parse(op.payload)
          await prisma.expense.updateMany({
            where: { id, userId },
            data: { deletedAt: new Date() },
          })
        } else {
          const e = expenseBody.parse(op.payload)
          await assertCategory(userId, e.categoryId)
          const existing = await prisma.expense.findUnique({ where: { id: e.id } })
          if (existing && existing.userId !== userId) throw new Error('id conflict')
          // Last-write-wins on updatedAt
          if (!existing || (e.updatedAt && new Date(e.updatedAt) >= existing.updatedAt)) {
            await prisma.expense.upsert({
              where: { id: e.id },
              create: toRow(userId, e),
              update: { ...toRow(userId, e), deletedAt: null },
            })
          }
        }
      } else if (op.entity === 'category') {
        if (op.op === 'delete') {
          const { id } = z.object({ id: z.string() }).parse(op.payload)
          await softDeleteCategory(userId, id)
        } else if (op.op === 'create') {
          const c = categoryPayload.parse(op.payload)
          await prisma.category.upsert({
            where: { userId_id: { userId, id: c.id } },
            create: { ...c, userId, isDefault: c.isDefault ?? false, sortOrder: c.sortOrder ?? 0 },
            update: { name: c.name, icon: c.icon, color: c.color, deletedAt: null },
          })
        } else {
          const c = categoryPayload.partial().extend({ id: z.string() }).parse(op.payload)
          await prisma.category.updateMany({
            where: { userId, id: c.id },
            data: { name: c.name, icon: c.icon, color: c.color },
          })
        }
      } else if (op.entity === 'recurringRule') {
        if (op.op === 'delete') {
          const { id } = z.object({ id: z.string() }).parse(op.payload)
          await prisma.recurringRule.updateMany({
            where: { id, userId },
            data: { deletedAt: new Date(), active: false },
          })
        } else {
          const r = recurringPayload.parse(op.payload)
          await assertCategory(userId, r.categoryId)
          const existing = await prisma.recurringRule.findUnique({ where: { id: r.id } })
          if (existing && existing.userId !== userId) throw new Error('id conflict')
          if (!existing || (r.updatedAt && new Date(r.updatedAt) >= existing.updatedAt)) {
            await prisma.recurringRule.upsert({
              where: { id: r.id },
              create: toRuleRow(userId, r),
              update: { ...toRuleRow(userId, r), deletedAt: null },
            })
          }
        }
      } else {
        const b = budgetPayload.parse(op.payload)
        await prisma.budget.upsert({
          where: { userId_month: { userId, month: b.month } },
          create: { ...b, userId },
          update: { amount: b.amount },
        })
      }
      results.push({ opId: op.opId, ok: true })
    } catch (err) {
      results.push({ opId: op.opId, ok: false, error: err instanceof Error ? err.message : 'failed' })
    }
  }
  ok(res, { results })
})

expensesRouter.get('/:id', async (req, res) => {
  const expense = await prisma.expense.findUnique({ where: { id: req.params.id } })
  if (!expense || expense.userId !== req.userId || expense.deletedAt) {
    throw new HttpError('NOT_FOUND', 'Expense not found')
  }
  ok(res, { expense })
})

expensesRouter.put('/:id', async (req, res) => {
  const input = expenseBody.parse({ ...req.body, id: req.params.id })
  const existing = await prisma.expense.findUnique({ where: { id: req.params.id } })
  if (!existing || existing.userId !== req.userId || existing.deletedAt) {
    throw new HttpError('NOT_FOUND', 'Expense not found')
  }
  await assertCategory(req.userId, input.categoryId)
  const expense = await prisma.expense.update({
    where: { id: existing.id },
    data: toRow(req.userId, input),
  })
  ok(res, { expense })
})

expensesRouter.delete('/:id', async (req, res) => {
  const existing = await prisma.expense.findUnique({ where: { id: req.params.id } })
  if (!existing || existing.userId !== req.userId || existing.deletedAt) {
    throw new HttpError('NOT_FOUND', 'Expense not found')
  }
  await prisma.expense.update({ where: { id: existing.id }, data: { deletedAt: new Date() } })
  res.status(204).end()
})

/** Shared with categories route: soft-delete + reassign expenses to fallback. */
export async function softDeleteCategory(userId: string, id: string, reassignTo?: string) {
  if (id === FALLBACK_CATEGORY_ID) throw new HttpError('FORBIDDEN', '"Others" cannot be deleted')
  const target = reassignTo ?? FALLBACK_CATEGORY_ID
  await prisma.$transaction(async (tx) => {
    // Ensure fallback exists (recreate the seeded "Others" if it was deleted)
    await tx.category.upsert({
      where: { userId_id: { userId, id: FALLBACK_CATEGORY_ID } },
      create: {
        userId,
        id: FALLBACK_CATEGORY_ID,
        name: 'Others',
        icon: 'more-horizontal',
        color: 'slate',
        isDefault: true,
        sortOrder: 9,
      },
      update: { deletedAt: null },
    })
    await tx.expense.updateMany({
      where: { userId, categoryId: id },
      data: { categoryId: target, updatedAt: new Date() },
    })
    await tx.category.updateMany({ where: { userId, id }, data: { deletedAt: new Date() } })
  })
}
