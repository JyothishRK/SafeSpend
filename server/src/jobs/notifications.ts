import cron from 'node-cron'
import { budgetSummary, monthKey, monthRange } from '../lib/budget.js'
import { isPushEnabled, sendPush } from '../lib/push.js'
import { prisma } from '../lib/prisma.js'
import { runSafely } from './run.js'

function formatInr(minor: number) {
  return `₹${(minor / 100).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`
}

async function usersWithPush() {
  return prisma.notificationSettings.findMany({
    where: { enabled: true, pushSubscription: { not: null } },
    include: { user: true },
  })
}

/** Morning digest at 8:00 — today's safe spend. */
async function sendMorningDigests() {
  if (!isPushEnabled()) return
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  for (const settings of await usersWithPush()) {
    if (!settings.morningDigest || !settings.pushSubscription) continue
    if (settings.lastMorningAt && settings.lastMorningAt >= todayStart) continue

    const month = monthKey(now)
    const { start, end } = monthRange(now)
    const [budget, expenses] = await Promise.all([
      prisma.budget.findUnique({ where: { userId_month: { userId: settings.userId, month } } }),
      prisma.expense.findMany({
        where: { userId: settings.userId, deletedAt: null, occurredAt: { gte: start, lte: end } },
      }),
    ])
    const spentMonth = expenses.reduce((s, e) => s + e.amount, 0)
    const spentToday = expenses
      .filter((e) => e.occurredAt >= todayStart)
      .reduce((s, e) => s + e.amount, 0)
    const summary = budgetSummary(budget?.amount ?? null, spentMonth, spentToday, now)

    const body =
      summary.status === 'over'
        ? `You're over budget by ${formatInr(-summary.remainingBudget)}. Time for a no-spend day.`
        : `Your daily limit is ${formatInr(summary.dailyLimit)}. Savings so far: ${formatInr(summary.savings)}.`

    const sent = await sendPush(settings.pushSubscription, {
      title: 'Good morning — SafeSpend',
      body,
    })
    if (sent) {
      await prisma.notificationSettings.update({
        where: { userId: settings.userId },
        data: { lastMorningAt: now },
      })
    }
  }
}

/** Evening reminder if no expense logged today. */
async function sendDailyReminders() {
  if (!isPushEnabled()) return
  const now = new Date()
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate())

  for (const settings of await usersWithPush()) {
    if (!settings.dailyReminder || !settings.pushSubscription) continue
    if (settings.lastReminderAt && settings.lastReminderAt >= todayStart) continue

    const count = await prisma.expense.count({
      where: {
        userId: settings.userId,
        deletedAt: null,
        occurredAt: { gte: todayStart },
      },
    })
    if (count > 0) continue

    const sent = await sendPush(settings.pushSubscription, {
      title: 'Log today\'s spending?',
      body: "You haven't recorded any expenses today. A quick tap keeps your budget accurate.",
    })
    if (sent) {
      await prisma.notificationSettings.update({
        where: { userId: settings.userId },
        data: { lastReminderAt: now },
      })
    }
  }
}

/** Budget threshold alerts (80 / 90 / 100 %) — once per threshold per month. */
async function sendThresholdAlerts() {
  if (!isPushEnabled()) return
  const now = new Date()
  const month = monthKey(now)
  const { start, end } = monthRange(now)

  for (const settings of await usersWithPush()) {
    if (!settings.pushSubscription) continue

    const [budget, expenses] = await Promise.all([
      prisma.budget.findUnique({ where: { userId_month: { userId: settings.userId, month } } }),
      prisma.expense.findMany({
        where: { userId: settings.userId, deletedAt: null, occurredAt: { gte: start, lte: end } },
      }),
    ])
    if (!budget?.amount) continue

    const spent = expenses.reduce((s, e) => s + e.amount, 0)
    const pct = Math.floor((spent / budget.amount) * 100)
    const thresholds = [
      { pct: 100, enabled: settings.threshold100, label: 'Budget fully used' },
      { pct: 90, enabled: settings.threshold90, label: '90% of budget used' },
      { pct: 80, enabled: settings.threshold80, label: '80% of budget used' },
    ].filter((t) => t.enabled && pct >= t.pct)

    if (thresholds.length === 0) continue
    const highest = thresholds[0]!
    const alreadySent =
      settings.alertMonth === month && (settings.alertThreshold ?? 0) >= highest.pct
    if (alreadySent) continue

    const sent = await sendPush(settings.pushSubscription, {
      title: 'Budget alert',
      body: `${highest.label} — ${formatInr(spent)} of ${formatInr(budget.amount)} this month.`,
    })
    if (sent) {
      await prisma.notificationSettings.update({
        where: { userId: settings.userId },
        data: { alertMonth: month, alertThreshold: highest.pct },
      })
    }
  }
}

export function startNotificationJobs() {
  if (!isPushEnabled()) return
  cron.schedule('0 8 * * *', () => runSafely('push', sendMorningDigests))
  cron.schedule('0 20 * * *', () => runSafely('push', sendDailyReminders))
  cron.schedule('0 * * * *', () => runSafely('push', sendThresholdAlerts))
  console.log('[push] notification cron jobs scheduled')
}
