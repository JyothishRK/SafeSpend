import { Router } from 'express'
import { z } from 'zod'
import { idText, styleText } from '../lib/bounded.js'
import { HttpError, ok } from '../lib/errors.js'
import { prisma } from '../lib/prisma.js'
import { assertRoom } from '../lib/quota.js'
import { requireAuth } from '../middleware/auth.js'
import { softDeleteCategory } from './expenses.js'

const categoryBody = z.object({
  id: idText.optional(),
  name: z.string().trim().min(1).max(24),
  icon: styleText.min(1),
  color: styleText.min(1),
})

export async function assertUniqueName(userId: string, name: string, excludeId?: string) {
  const clash = await prisma.category.findFirst({
    where: { userId, deletedAt: null, name, ...(excludeId && { NOT: { id: excludeId } }) },
  })
  if (clash) throw new HttpError('CONFLICT', 'A category with this name already exists')
}

/** Last in the list. The column is a 32-bit integer, so a timestamp does not fit. */
export async function nextSortOrder(userId: string): Promise<number> {
  return prisma.category.count({ where: { userId } })
}

export const categoriesRouter = Router()
categoriesRouter.use(requireAuth)

categoriesRouter.get('/', async (req, res) => {
  const categories = await prisma.category.findMany({
    where: { userId: req.userId, deletedAt: null },
    orderBy: { sortOrder: 'asc' },
  })
  ok(res, { categories })
})

categoriesRouter.post('/', async (req, res) => {
  const input = categoryBody.parse(req.body)
  await assertUniqueName(req.userId, input.name)
  await assertRoom(req.userId, 'category')
  const category = await prisma.category.create({
    data: {
      userId: req.userId,
      id: input.id ?? crypto.randomUUID(),
      name: input.name,
      icon: input.icon,
      color: input.color,
      sortOrder: await nextSortOrder(req.userId),
    },
  })
  ok(res, { category }, 201)
})

categoriesRouter.put('/:id', async (req, res) => {
  const input = categoryBody.omit({ id: true }).parse(req.body)
  const existing = await prisma.category.findUnique({
    where: { userId_id: { userId: req.userId, id: req.params.id } },
  })
  if (!existing || existing.deletedAt) throw new HttpError('NOT_FOUND', 'Category not found')
  await assertUniqueName(req.userId, input.name, existing.id)
  const category = await prisma.category.update({
    where: { userId_id: { userId: req.userId, id: existing.id } },
    data: input,
  })
  ok(res, { category })
})

categoriesRouter.delete('/:id', async (req, res) => {
  const existing = await prisma.category.findUnique({
    where: { userId_id: { userId: req.userId, id: req.params.id } },
  })
  if (!existing || existing.deletedAt) throw new HttpError('NOT_FOUND', 'Category not found')
  const reassignTo = typeof req.query.reassignTo === 'string' ? req.query.reassignTo : undefined
  await softDeleteCategory(req.userId, req.params.id, reassignTo)
  res.status(204).end()
})
