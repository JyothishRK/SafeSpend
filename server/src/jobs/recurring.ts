import { randomUUID } from 'node:crypto'
import cron from 'node-cron'
import { advanceNextRun } from '../lib/recurring.js'
import { prisma } from '../lib/prisma.js'

/** Materialize due recurring rules into expenses (runs hourly). */
export async function processRecurringRules(): Promise<number> {
  const now = new Date()
  const due = await prisma.recurringRule.findMany({
    where: { active: true, deletedAt: null, nextRunAt: { lte: now } },
    take: 200,
  })

  let created = 0
  for (const rule of due) {
    const cat = await prisma.category.findUnique({
      where: { userId_id: { userId: rule.userId, id: rule.categoryId } },
    })
    if (!cat || cat.deletedAt) continue

    const expenseId = randomUUID()
    const occurredAt = new Date(rule.nextRunAt)
    const nextRunAt = advanceNextRun(
      occurredAt,
      rule.frequency as 'daily' | 'weekly' | 'monthly',
      rule.interval,
      rule.dayOfWeek,
      rule.dayOfMonth,
    )

    await prisma.$transaction([
      prisma.expense.create({
        data: {
          id: expenseId,
          userId: rule.userId,
          categoryId: rule.categoryId,
          amount: rule.amount,
          title: rule.title,
          note: rule.note,
          occurredAt,
          paymentMethod: rule.paymentMethod,
          merchant: rule.merchant,
          isRecurring: true,
          recurringRuleId: rule.id,
        },
      }),
      prisma.recurringRule.update({
        where: { id: rule.id },
        data: { lastRunAt: occurredAt, nextRunAt },
      }),
    ])
    created++
  }
  if (created > 0) console.log(`[recurring] materialized ${created} expense(s)`)
  return created
}

export function startRecurringJob() {
  cron.schedule('5 * * * *', () => void processRecurringRules())
  void processRecurringRules()
}
