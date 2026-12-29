import type { RecurringRule } from '@prisma/client'
import cron from 'node-cron'
import { env } from '../env.js'
import { advanceNextRun, dayOfMonthAt, occurrenceId, skipTo, type Frequency } from '../lib/recurring.js'
import { FALLBACK_CATEGORY_ID } from '../lib/defaultCategories.js'
import { prisma } from '../lib/prisma.js'
import { runSafely } from './run.js'

const PAGE = 200
const MAX_PAGES = 25
const MAX_PER_USER = 100
/** No real rule is older. One that is could not be counted on, and would take up a place every hour. */
const EARLIEST = new Date('2000-01-01')
/** Occurrences missed longer ago, such as while a rule was paused, are skipped and not recorded late. */
const MAX_LATE_MS = 62 * 86_400_000

/**
 * Materialize due recurring rules into expenses (runs hourly). Oldest first and page by page, and a rule
 * that cannot run is set aside, so that nobody's rules can hold up everyone else's.
 */
export async function processRecurringRules(): Promise<number> {
  const now = new Date()
  const setAside: string[] = []
  const doneForNow: string[] = []
  const perUser = new Map<string, number>()
  let created = 0
  for (let page = 0; page < MAX_PAGES; page++) {
    const due = await prisma.recurringRule.findMany({
      where: { active: true, deletedAt: null, nextRunAt: { gte: EARLIEST, lte: now }, id: { notIn: setAside }, userId: { notIn: doneForNow } },
      orderBy: [{ nextRunAt: 'asc' }, { id: 'asc' }],
      take: PAGE,
      include: { user: { select: { timeZone: true } } },
    })
    if (due.length === 0) break
    for (const rule of due) {
      const runs = (perUser.get(rule.userId) ?? 0) + 1
      perUser.set(rule.userId, runs)
      if (runs > MAX_PER_USER) {
        if (!doneForNow.includes(rule.userId)) doneForNow.push(rule.userId) // the rest comes with the next run
        continue
      }
      try {
        if (await runRule(rule, rule.user.timeZone ?? env.timeZone)) created++
      } catch (err) {
        setAside.push(rule.id)
        console.error('[recurring] a rule failed:', err instanceof Error ? err.message : err)
      }
    }
  }
  if (created > 0) console.log(`[recurring] materialized ${created} expense(s)`)
  return created
}

/**
 * Records one occurrence and moves the rule on. Safe to repeat: two servers overlap during a deploy, and an
 * edit from an offline device can put a rule back to a date that is already recorded.
 * A rule whose category is gone goes to "Others", or is paused without one.
 */
async function runRule(rule: RecurringRule, timeZone: string): Promise<boolean> {
  const cat = await prisma.category.findUnique({
    where: { userId_id: { userId: rule.userId, id: rule.categoryId } },
  })
  if (!cat || cat.deletedAt) {
    // Deleting a category did not always move its rules along with its expenses.
    const others = await prisma.category.findUnique({
      where: { userId_id: { userId: rule.userId, id: FALLBACK_CATEGORY_ID } },
    })
    if (others && !others.deletedAt && rule.categoryId !== FALLBACK_CATEGORY_ID) {
      await prisma.recurringRule.update({ where: { id: rule.id }, data: { categoryId: FALLBACK_CATEGORY_ID } })
      return runRule({ ...rule, categoryId: FALLBACK_CATEGORY_ID }, timeZone)
    }
    await prisma.recurringRule.update({ where: { id: rule.id }, data: { active: false } })
    return false
  }

  const frequency = rule.frequency as Frequency
  const dayOfMonth = rule.dayOfMonth ?? (frequency === 'monthly' ? dayOfMonthAt(rule.nextRunAt, timeZone) : null)
  const cutoff = new Date(Date.now() - MAX_LATE_MS)
  const occurredAt = skipTo(cutoff, rule.nextRunAt, frequency, rule.interval, timeZone, dayOfMonth)
  if (occurredAt.getTime() > Date.now()) {
    await prisma.recurringRule.update({ where: { id: rule.id }, data: { nextRunAt: occurredAt, dayOfMonth } })
    return false
  }
  const nextRunAt = advanceNextRun(occurredAt, frequency, rule.interval, timeZone, dayOfMonth)

  const [{ count }] = await prisma.$transaction([
    prisma.expense.createMany({
      data: [{
        id: occurrenceId(rule.id, occurredAt),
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
      }],
      skipDuplicates: true,
    }),
    // Only from the date it was read with, so that an edit made meanwhile is kept.
    prisma.recurringRule.updateMany({
      where: { id: rule.id, nextRunAt: rule.nextRunAt },
      data: { lastRunAt: occurredAt, nextRunAt, dayOfMonth },
    }),
  ])
  return count === 1
}

export function startRecurringJob() {
  cron.schedule('5 * * * *', () => runSafely('recurring', processRecurringRules))
  runSafely('recurring', processRecurringRules)
}
