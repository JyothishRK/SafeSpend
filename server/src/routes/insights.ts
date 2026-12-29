import { Router } from 'express'
import { z } from 'zod'
import { budgetSummary, daysInMonth, monthKey, monthRange } from '../lib/budget.js'
import { ok } from '../lib/errors.js'
import { prisma } from '../lib/prisma.js'
import { settingsOf } from '../lib/settings.js'
import { exact, totalOf } from '../lib/storedAmount.js'
import { tidy } from '../lib/amount.js'
import { requireAuth } from '../middleware/auth.js'

const dayKey = (d: Date) => d.toISOString().slice(0, 10)

/** ISO week start (Monday) as yyyy-MM-dd. */
function weekKey(d: Date): string {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()))
  const day = date.getUTCDay() || 7
  date.setUTCDate(date.getUTCDate() - day + 1)
  return date.toISOString().slice(0, 10)
}

export const dashboardRouter = Router()
dashboardRouter.use(requireAuth)

dashboardRouter.get('/', async (req, res) => {
  const date = z.string().date().optional().parse(req.query.date || undefined)
  const now = date ? new Date(`${date}T12:00:00`) : new Date()
  const { start, end } = monthRange(now)
  const dayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())
  const dayEnd = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999)

  const [budget, monthExpenses, todayExpenses, { currency }] = await Promise.all([
    prisma.budget.findUnique({
      where: { userId_month: { userId: req.userId, month: monthKey(now) } },
    }),
    prisma.expense.findMany({
      where: { userId: req.userId, deletedAt: null, occurredAt: { gte: start, lte: end } },
    }),
    prisma.expense.findMany({
      where: { userId: req.userId, deletedAt: null, occurredAt: { gte: dayStart, lte: dayEnd } },
      orderBy: { occurredAt: 'desc' },
    }),
    settingsOf(req.userId),
  ])

  const spentMonth = totalOf(monthExpenses)
  const spentToday = totalOf(todayExpenses)
  const hasHistory = monthExpenses.some((e) => e.occurredAt < dayStart)
  const summary = budgetSummary(budget && exact(budget), spentMonth, spentToday, now, currency, hasHistory)
  ok(res, { ...summary, todayExpenses })
})

export const analyticsRouter = Router()
analyticsRouter.use(requireAuth)

analyticsRouter.get('/', async (req, res) => {
  const q = z
    .object({ from: z.string().date().optional(), to: z.string().date().optional() })
    .parse(req.query)
  const now = new Date()
  const { start: defFrom, end: defTo } = monthRange(now)
  const from = q.from ? new Date(q.from) : defFrom
  const to = q.to ? new Date(`${q.to}T23:59:59.999`) : defTo

  const trendStart = new Date(now.getFullYear(), now.getMonth() - 5, 1)
  const [rangeExpenses, trendExpenses, budget, trendBudgets] = await Promise.all([
    prisma.expense.findMany({
      where: { userId: req.userId, deletedAt: null, occurredAt: { gte: from, lte: to } },
    }),
    prisma.expense.findMany({
      where: { userId: req.userId, deletedAt: null, occurredAt: { gte: trendStart } },
      select: { occurredAt: true, amount: true, mils: true },
    }),
    prisma.budget.findUnique({
      where: { userId_month: { userId: req.userId, month: monthKey(now) } },
    }),
    prisma.budget.findMany({
      where: {
        userId: req.userId,
        month: { gte: monthKey(trendStart), lte: monthKey(now) },
      },
    }),
  ])

  const budgetByMonth = new Map(trendBudgets.map((b) => [b.month, exact(b)]))

  const dailyTotals = new Map<string, number>()
  const weeklyTotals = new Map<string, number>()
  const byCategory = new Map<string, { total: number; count: number }>()
  let total = 0
  for (const e of rangeExpenses) {
    const amount = exact(e)
    total = tidy(total + amount)
    const dk = dayKey(e.occurredAt)
    dailyTotals.set(dk, tidy((dailyTotals.get(dk) ?? 0) + amount))
    const wk = weekKey(e.occurredAt)
    weeklyTotals.set(wk, tidy((weeklyTotals.get(wk) ?? 0) + amount))
    const c = byCategory.get(e.categoryId) ?? { total: 0, count: 0 }
    byCategory.set(e.categoryId, { total: tidy(c.total + amount), count: c.count + 1 })
  }

  const monthlyTrend = new Map<string, number>()
  for (const e of trendExpenses) {
    const mk = monthKey(e.occurredAt)
    monthlyTrend.set(mk, tidy((monthlyTrend.get(mk) ?? 0) + exact(e)))
  }

  const rangeDays = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86_400_000))
  const elapsedDays = Math.min(rangeDays, now.getDate())
  const spentThisMonth = monthlyTrend.get(monthKey(now)) ?? 0

  ok(res, {
    dailyTotals: [...dailyTotals.entries()]
      .sort()
      .map(([date, amount]) => ({ date, total: amount })),
    weeklyTotals: [...weeklyTotals.entries()]
      .sort()
      .map(([week, amount]) => ({ week, total: amount })),
    monthlyTrend: [...monthlyTrend.entries()]
      .sort()
      .map(([month, amount]) => ({ month, total: amount, budget: budgetByMonth.get(month) ?? null })),
    byCategory: [...byCategory.entries()]
      .map(([categoryId, v]) => ({
        categoryId,
        total: v.total,
        count: v.count,
        share: total > 0 ? v.total / total : 0,
      }))
      .sort((a, b) => b.total - a.total),
    averageDailySpend: Math.round(total / Math.max(1, elapsedDays)),
    utilization: budget ? spentThisMonth / exact(budget) : 0,
    projectedSpend: Math.round((spentThisMonth / now.getDate()) * daysInMonth(now)),
  })
})
