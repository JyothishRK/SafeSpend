import { Router } from 'express'
import { z } from 'zod'
import { catNameMap, expensesToCsv, expensesToPdf, expensesToXlsx } from '../lib/exportFormats.js'
import { prisma } from '../lib/prisma.js'
import { requireAuth } from '../middleware/auth.js'
import * as limits from '../middleware/limits.js'

export const exportRouter = Router()
exportRouter.use(requireAuth)

exportRouter.get('/', limits.exports_, async (req, res) => {
  const q = z
    .object({
      format: z.enum(['csv', 'xlsx', 'pdf']).default('csv'),
      from: z.string().date().optional(),
      to: z.string().date().optional(),
    })
    .parse(req.query)

  const [expenses, categories] = await Promise.all([
    prisma.expense.findMany({
      where: {
        userId: req.userId,
        deletedAt: null,
        ...((q.from || q.to) && {
          occurredAt: {
            ...(q.from && { gte: new Date(q.from) }),
            ...(q.to && { lte: new Date(`${q.to}T23:59:59.999Z`) }),
          },
        }),
      },
      orderBy: { occurredAt: 'desc' },
    }),
    prisma.category.findMany({ where: { userId: req.userId } }),
  ])
  const names = catNameMap(categories)
  const stamp = new Date().toISOString().slice(0, 10)

  if (q.format === 'csv') {
    res
      .type('text/csv')
      .setHeader('Content-Disposition', `attachment; filename="safespend-export-${stamp}.csv"`)
      .send(expensesToCsv(expenses, names))
    return
  }

  if (q.format === 'xlsx') {
    const buf = await expensesToXlsx(expenses, names)
    res
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .setHeader('Content-Disposition', `attachment; filename="safespend-export-${stamp}.xlsx"`)
      .send(buf)
    return
  }

  const pdf = await expensesToPdf(expenses, names)
  res
    .type('application/pdf')
    .setHeader('Content-Disposition', `attachment; filename="safespend-export-${stamp}.pdf"`)
    .send(pdf)
})
