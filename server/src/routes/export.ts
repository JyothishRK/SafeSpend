import { Router } from 'express'
import { z } from 'zod'
import { catNameMap, expensesToCsv, expensesToPdf, expensesToXlsx } from '../lib/exportFormats.js'
import { HttpError } from '../lib/errors.js'
import { prisma } from '../lib/prisma.js'
import { addDays, dayKey, zonedInstant } from '../lib/zonedTime.js'
import { settingsOf } from '../lib/settings.js'
import { requireAuth } from '../middleware/auth.js'
import * as limits from '../middleware/limits.js'

/** Files are built in memory, and a PDF or workbook holds up other requests while it is. */
const MAX_ROWS = { csv: 50_000, xlsx: 10_000, pdf: 2_000 } as const

const day = z.string().date().regex(/^20/, 'Expected a year from 2000 to 2099')

export const exportRouter = Router()
exportRouter.use(requireAuth)

exportRouter.get('/', limits.exports_, async (req, res) => {
  const q = z
    .object({
      format: z.enum(['csv', 'xlsx', 'pdf']).default('csv'),
      from: day.optional(),
      to: day.optional(),
    })
    .parse(req.query)

  const { currency, timeZone } = await settingsOf(req.userId)
  const [expenses, categories] = await Promise.all([
    prisma.expense.findMany({
      where: {
        userId: req.userId,
        deletedAt: null,
        ...((q.from || q.to) && {
          occurredAt: {
            ...(q.from && { gte: zonedInstant(q.from, timeZone) }),
            ...(q.to && { lt: zonedInstant(addDays(q.to, 1), timeZone) }),
          },
        }),
      },
      orderBy: { occurredAt: 'desc' },
      take: MAX_ROWS[q.format] + 1,
    }),
    prisma.category.findMany({ where: { userId: req.userId } }),
  ])
  if (expenses.length > MAX_ROWS[q.format]) {
    throw new HttpError('VALIDATION_ERROR', `At most ${MAX_ROWS[q.format].toLocaleString('en-US')} expenses fit in one ${q.format.toUpperCase()} file. Choose a shorter period`)
  }
  const names = catNameMap(categories)
  const stamp = dayKey(new Date(), timeZone)

  if (q.format === 'csv') {
    res
      .type('text/csv')
      .setHeader('Content-Disposition', `attachment; filename="safespend-export-${stamp}.csv"`)
      .send(expensesToCsv(expenses, names, timeZone, currency))
    return
  }

  if (q.format === 'xlsx') {
    const buf = await expensesToXlsx(expenses, names, timeZone)
    res
      .type('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      .setHeader('Content-Disposition', `attachment; filename="safespend-export-${stamp}.xlsx"`)
      .send(buf)
    return
  }

  const pdf = await expensesToPdf(expenses, names, timeZone, currency)
  res
    .type('application/pdf')
    .setHeader('Content-Disposition', `attachment; filename="safespend-export-${stamp}.pdf"`)
    .send(pdf)
})
