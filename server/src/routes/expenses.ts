import { Router } from 'express'
import { z } from 'zod'
import {
  boundedArray,
  CONTROL_CHARS_MESSAGE,
  dueAt,
  idText,
  MAX_MINOR,
  noControlChars,
  styleText,
  uuidText,
} from '../lib/bounded.js'
import { FALLBACK_CATEGORY_ID } from '../lib/defaultCategories.js'
import { HttpError, ok } from '../lib/errors.js'
import { prisma } from '../lib/prisma.js'
import { assertRoom } from '../lib/quota.js'
import { dayOfMonthAt } from '../lib/recurring.js'
import { settingsOf } from '../lib/settings.js'
import { amountFields, storedAmount, type StoredAmount } from '../lib/storedAmount.js'
import { requireAuth } from '../middleware/auth.js'
import { saveBudget } from './budget.js'

/** A clock a few seconds (or minutes) fast shouldn't block a sync; a day ahead still should. */
const FUTURE_SLACK_MS = 10 * 60_000

export const expenseBody = z.object({
  id: uuidText,
  ...amountFields,
  title: z.string().trim().min(1).max(120).refine(noControlChars, CONTROL_CHARS_MESSAGE),
  note: z.string().max(500).refine(noControlChars, CONTROL_CHARS_MESSAGE).nullish(),
  categoryId: idText,
  occurredAt: z
    .string()
    .datetime()
    .refine((v) => new Date(v).getTime() <= Date.now() + FUTURE_SLACK_MS, "Future dates aren't allowed"),
  paymentMethod: z.enum(['cash', 'upi', 'card', 'netbanking', 'wallet', 'other']),
  merchant: z.string().max(120).refine(noControlChars, CONTROL_CHARS_MESSAGE).nullish(),
  location: z.string().max(120).refine(noControlChars, CONTROL_CHARS_MESSAGE).nullish(),
  isRecurring: z.boolean().default(false),
  recurringRuleId: idText.nullish(),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
})

const listQuery = z.object({
  from: z.string().date().optional(),
  to: z.string().date().optional(),
  categoryId: z.string().optional(),
  paymentMethod: z.string().optional(),
  minAmount: z.coerce.number().int().min(-MAX_MINOR).max(MAX_MINOR).optional(),
  maxAmount: z.coerce.number().int().min(-MAX_MINOR).max(MAX_MINOR).optional(),
  q: z.string().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
})

export async function assertCategory(userId: string, categoryId: string) {
  const cat = await prisma.category.findUnique({
    where: { userId_id: { userId, id: categoryId } },
  })
  if (!cat || cat.deletedAt) {
    throw new HttpError('VALIDATION_ERROR', 'Category not found', [
      { field: 'categoryId', message: 'Category not found' },
    ])
  }
}

export function toRow(userId: string, e: z.infer<typeof expenseBody>, before?: StoredAmount) {
  return {
    id: e.id,
    userId,
    ...storedAmount(e, before),
    title: e.title,
    note: e.note ?? null,
    categoryId: e.categoryId,
    occurredAt: new Date(e.occurredAt),
    paymentMethod: e.paymentMethod,
    merchant: e.merchant ?? null,
    location: e.location ?? null,
    isRecurring: e.isRecurring,
    recurringRuleId: e.recurringRuleId ?? null,
    // Server-stamped write time for /sync's delta pull — never the client's.
    syncedAt: new Date(),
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
  await assertRoom(req.userId, 'expense')
  const expense = await prisma.expense.create({ data: toRow(req.userId, input) })
  ok(res, { expense }, 201)
})

/**
 * Offline outbox replay (docs/02 §Sync). Ops are applied in order; each op
 * reports its own outcome so one poisoned op doesn't block the queue.
 */
export const batchSchema = z.object({
  operations: boundedArray(
    z.object({
      opId: z.string().max(100),
      entity: z.enum(['expense', 'category', 'budget', 'recurringRule']),
      op: z.enum(['create', 'update', 'delete']),
      /** Checked for each operation, so that a missing one fails alone and not the whole batch. */
      payload: z.unknown().optional(),
      ts: z.string().max(40),
    }),
    100,
    'Too many operations (max 100)',
  ),
})

const categoryPayload = z.object({
  id: idText,
  name: z.string().trim().min(1).max(24).refine(noControlChars, CONTROL_CHARS_MESSAGE),
  icon: styleText,
  color: styleText,
  isDefault: z.boolean().optional(),
  sortOrder: z.number().int().min(-1_000_000).max(1_000_000).optional().catch(0),
})

const budgetPayload = z.object({
  month: z.string().regex(/^\d{4}-\d{2}$/),
  ...amountFields,
})

const recurringPayload = z.object({
  id: uuidText,
  ...amountFields,
  title: z.string().trim().min(1).max(120).refine(noControlChars, CONTROL_CHARS_MESSAGE),
  note: z.string().max(500).refine(noControlChars, CONTROL_CHARS_MESSAGE).nullish(),
  categoryId: idText,
  paymentMethod: z.enum(['cash', 'upi', 'card', 'netbanking', 'wallet', 'other']),
  merchant: z.string().max(120).refine(noControlChars, CONTROL_CHARS_MESSAGE).nullish(),
  frequency: z.enum(['daily', 'weekly', 'monthly']),
  interval: z.number().int().min(1).max(12).default(1),
  dayOfWeek: z.number().int().min(0).max(6).nullish(),
  dayOfMonth: z.number().int().min(1).max(31).nullish(),
  nextRunAt: dueAt,
  lastRunAt: z.string().datetime().nullish(),
  active: z.boolean().default(true),
  createdAt: z.string().datetime().optional(),
  updatedAt: z.string().datetime().optional(),
})

async function toRuleRow(userId: string, r: z.infer<typeof recurringPayload>, before?: StoredAmount) {
  const nextRunAt = new Date(r.nextRunAt)
  return {
    id: r.id,
    userId,
    ...storedAmount(r, before),
    title: r.title,
    note: r.note ?? null,
    categoryId: r.categoryId,
    paymentMethod: r.paymentMethod,
    merchant: r.merchant ?? null,
    frequency: r.frequency,
    interval: r.interval,
    dayOfWeek: r.dayOfWeek ?? null,
    // Earlier app versions leave it out.
    dayOfMonth:
      r.dayOfMonth ?? (r.frequency === 'monthly' ? dayOfMonthAt(nextRunAt, (await settingsOf(userId)).timeZone) : null),
    nextRunAt,
    lastRunAt: r.lastRunAt ? new Date(r.lastRunAt) : null,
    active: r.active,
    syncedAt: new Date(),
    ...(r.updatedAt && { updatedAt: new Date(r.updatedAt) }),
  }
}

type BatchOp = z.infer<typeof batchSchema>['operations'][number]
type BatchResult = { opId: string; ok: boolean; error?: string }
type Known = StoredAmount & { id: string; userId: string; updatedAt: Date }

/** What the app may see of a failure. A database message can name tables and values. */
function reasonOf(err: unknown): string {
  if (err instanceof HttpError) return err.message
  if (err instanceof z.ZodError) return `Validation: ${err.issues[0]?.message ?? 'invalid'}`
  if (err instanceof Error && err.message === 'id conflict') return err.message
  console.error('[batch]', err instanceof Error ? err.message.slice(0, 500) : err)
  return 'failed'
}

const payloadId = (o: BatchOp) => (o.payload as { id?: unknown } | null)?.id

export async function applyBatch(userId: string, operations: BatchOp[]): Promise<BatchResult[]> {
  const results: BatchResult[] = new Array(operations.length)
  const idsFor = (entity: BatchOp['entity']) =>
    operations
      .filter((o) => o.entity === entity && o.op !== 'delete')
      .map(payloadId)
      .filter((id): id is string => typeof id === 'string')
  const expenseIds = idsFor('expense')
  const ruleIds = idsFor('recurringRule')
  const loadExpenses = () =>
    prisma.expense.findMany({
      where: { id: { in: expenseIds } },
      select: { id: true, userId: true, updatedAt: true, amount: true, mils: true },
    })

  // Preload once; not filtered by userId on rows so cross-user id conflicts are still detected.
  const [cats, expRows, ruleRows] = await Promise.all([
    prisma.category.findMany({ where: { userId, deletedAt: null }, select: { id: true } }),
    loadExpenses(),
    prisma.recurringRule.findMany({
      where: { id: { in: ruleIds } },
      select: { id: true, userId: true, updatedAt: true, amount: true, mils: true },
    }),
  ])
  const liveCats = new Set<string>(cats.map((c) => c.id))
  const expById = new Map<string, Known>(expRows.map((r) => [r.id, r]))
  const ruleById = new Map<string, Known>(ruleRows.map((r) => [r.id, r]))

  let pendingCreates: { i: number; opId: string; row: ReturnType<typeof toRow> }[] = []
  async function flush() {
    if (pendingCreates.length === 0) return
    const batch = pendingCreates
    pendingCreates = []
    try {
      await assertRoom(userId, 'expense', batch.length)
      await prisma.expense.createMany({ data: batch.map((p) => p.row), skipDuplicates: true })
      for (const p of batch) results[p.i] = { opId: p.opId, ok: true }
    } catch (err) {
      const error = reasonOf(err)
      for (const p of batch) results[p.i] = { opId: p.opId, ok: false, error }
    }
  }
  const assertLive = (categoryId: string) => {
    if (!liveCats.has(categoryId)) {
      throw new HttpError('VALIDATION_ERROR', 'Category not found', [
        { field: 'categoryId', message: 'Category not found' },
      ])
    }
  }

  for (const [i, op] of operations.entries()) {
    try {
      if (op.entity === 'expense' && op.op !== 'delete') {
        const e = expenseBody.parse(op.payload)
        assertLive(e.categoryId)
        const existing = expById.get(e.id)
        if (existing && existing.userId !== userId) throw new Error('id conflict')
        if (!existing) {
          const row = toRow(userId, e)
          pendingCreates.push({ i, opId: op.opId, row })
          expById.set(e.id, { ...row, updatedAt: row.updatedAt ?? new Date() })
          continue
        }
        await flush()
        // Last-write-wins on updatedAt
        if (e.updatedAt && new Date(e.updatedAt) >= existing.updatedAt) {
          const row = toRow(userId, e, existing)
          await prisma.expense.upsert({
            where: { id: e.id },
            create: row,
            update: { ...row, deletedAt: null },
          })
          expById.set(e.id, { ...row, updatedAt: row.updatedAt ?? new Date() })
        }
      } else {
        await flush()
        if (op.entity === 'expense') {
          const { id } = z.object({ id: z.string() }).parse(op.payload)
          await prisma.expense.updateMany({
            where: { id, userId },
            data: { deletedAt: new Date(), syncedAt: new Date() },
          })
          const known = expById.get(id)
          if (known && known.userId === userId) known.updatedAt = new Date()
        } else if (op.entity === 'category') {
          if (op.op === 'delete') {
            const { id } = z.object({ id: z.string() }).parse(op.payload)
            await softDeleteCategory(userId, id)
            liveCats.delete(id)
            liveCats.add(FALLBACK_CATEGORY_ID)
            for (const r of await loadExpenses()) expById.set(r.id, r)
          } else if (op.op === 'create') {
            const c = categoryPayload.parse(op.payload)
            if (!liveCats.has(c.id)) await assertRoom(userId, 'category')
            await prisma.category.upsert({
              where: { userId_id: { userId, id: c.id } },
              create: { ...c, userId, isDefault: c.isDefault ?? false, sortOrder: c.sortOrder ?? 0 },
              update: { name: c.name, icon: c.icon, color: c.color, deletedAt: null },
            })
            liveCats.add(c.id)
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
              data: { deletedAt: new Date(), active: false, syncedAt: new Date() },
            })
          } else {
            const r = recurringPayload.parse(op.payload)
            assertLive(r.categoryId)
            const existing = ruleById.get(r.id)
            if (existing && existing.userId !== userId) throw new Error('id conflict')
            if (!existing || (r.updatedAt && new Date(r.updatedAt) >= existing.updatedAt)) {
              const row = await toRuleRow(userId, r, existing)
              if (!existing) await assertRoom(userId, 'recurringRule')
              await prisma.recurringRule.upsert({
                where: { id: r.id },
                create: row,
                update: { ...row, deletedAt: null },
              })
              ruleById.set(r.id, { ...row, updatedAt: row.updatedAt ?? new Date() })
            }
          }
        } else {
          const b = budgetPayload.parse(op.payload)
          await saveBudget(userId, b)
        }
      }
      results[i] = { opId: op.opId, ok: true }
    } catch (err) {
      results[i] = { opId: op.opId, ok: false, error: reasonOf(err) }
    }
  }
  await flush()
  return results
}

expensesRouter.post('/batch', async (req, res) => {
  const { operations } = batchSchema.parse(req.body)
  ok(res, { results: await applyBatch(req.userId, operations) })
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
    data: toRow(req.userId, input, existing),
  })
  ok(res, { expense })
})

expensesRouter.delete('/:id', async (req, res) => {
  const existing = await prisma.expense.findUnique({ where: { id: req.params.id } })
  if (!existing || existing.userId !== req.userId || existing.deletedAt) {
    throw new HttpError('NOT_FOUND', 'Expense not found')
  }
  await prisma.expense.update({ where: { id: existing.id }, data: { deletedAt: new Date(), syncedAt: new Date() } })
  res.status(204).end()
})

/** Shared with categories route: soft-delete + reassign expenses to fallback. */
export async function softDeleteCategory(userId: string, id: string, reassignTo?: string) {
  if (id === FALLBACK_CATEGORY_ID) throw new HttpError('FORBIDDEN', '"Others" cannot be deleted')
  const target = reassignTo ?? FALLBACK_CATEGORY_ID
  if (target === id) throw new HttpError('VALIDATION_ERROR', 'Choose another category')
  if (target !== FALLBACK_CATEGORY_ID) await assertCategory(userId, target)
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
      data: { categoryId: target, updatedAt: new Date(), syncedAt: new Date() },
    })
    await tx.recurringRule.updateMany({
      where: { userId, categoryId: id },
      data: { categoryId: target, updatedAt: new Date(), syncedAt: new Date() },
    })
    await tx.category.updateMany({ where: { userId, id }, data: { deletedAt: new Date() } })
  })
}
