import type { Prisma } from '@prisma/client'
import cron from 'node-cron'
import { env } from '../env.js'
import { budgetSummary, safeLeftToday } from '../lib/budget.js'
import { formatMoney } from '../lib/money.js'
import { isPushEnabled, sendPush } from '../lib/push.js'
import { prisma } from '../lib/prisma.js'
import { exact, totalOf } from '../lib/storedAmount.js'
import { addDays, dayKey, daysInMonthOf, hourOf, zonedInstant } from '../lib/zonedTime.js'
import { budgetFor } from '../routes/budget.js'
import { runSafely } from './run.js'

const MORNING = 8
const EVENING = 20

/** Today and this month, as the calendar of the person's time zone has them. */
function calendar(now: Date, timeZone: string | null) {
  const zone = timeZone ?? env.timeZone
  const today = dayKey(now, zone)
  const first = `${today.slice(0, 7)}-01`
  return {
    today,
    month: today.slice(0, 7),
    hour: hourOf(now, zone),
    todayStart: zonedInstant(today, zone),
    thisMonth: { gte: zonedInstant(first, zone), lt: zonedInstant(addDays(first, daysInMonthOf(today)), zone) },
  }
}

type Recipient = Prisma.NotificationSettingsGetPayload<{ include: { user: true } }>

/** One person's problem must not keep the notification from everyone after them. */
async function forEachWithPush(notify: (settings: Recipient, subscription: string) => Promise<void>) {
  const all = await prisma.notificationSettings.findMany({
    where: { enabled: true, pushSubscription: { not: null } },
    include: { user: true },
  })
  for (const settings of all) {
    if (!settings.pushSubscription) continue
    try {
      await notify(settings, settings.pushSubscription)
    } catch (err) {
      console.error('[push] a notification failed:', err instanceof Error ? err.message : err)
    }
  }
}

/** Morning digest from 8:00 in the person's time zone — today's safe spend. */
export async function sendMorningDigests() {
  if (!isPushEnabled()) return
  const now = new Date()

  await forEachWithPush(async (settings, subscription) => {
    if (!settings.morningDigest) return
    const { today, month, hour, todayStart, thisMonth } = calendar(now, settings.user.timeZone)
    if (hour !== MORNING) return
    if (settings.lastMorningAt && settings.lastMorningAt >= todayStart) return

    const [budget, expenses] = await Promise.all([
      budgetFor(settings.userId, month),
      prisma.expense.findMany({
        where: { userId: settings.userId, deletedAt: null, occurredAt: thisMonth },
      }),
    ])
    // Nothing to say without a budget, not even a zero: a person with none set gets no digest.
    if (!budget) return
    const spentMonth = totalOf(expenses)
    const spentToday = totalOf(expenses.filter((e) => e.occurredAt >= todayStart))
    const hasHistory = expenses.some((e) => e.occurredAt < todayStart)
    const summary = budgetSummary(
      budget && exact(budget),
      spentMonth,
      spentToday,
      new Date(`${today}T12:00:00`),
      settings.user.currency,
      hasHistory,
    )
    const safeToday = safeLeftToday(
      exact(budget),
      spentMonth,
      spentToday,
      Number(today.slice(8)),
      daysInMonthOf(today),
      settings.user.currency,
    )
    const money = (minor: number) => formatMoney(minor, settings.user.currency)

    const body =
      summary.status === 'over'
        ? `You're over budget by ${money(-summary.remainingBudget)}. Time for a no-spend day.`
        : summary.hasHistory
          ? `Safe to spend today: ${money(safeToday)}. Savings so far: ${money(summary.savings)}.`
          : `Safe to spend today: ${money(safeToday)}.`

    const sent = await sendPush(subscription, {
      title: 'Good morning — SafeSpend',
      body,
    })
    if (sent) {
      await prisma.notificationSettings.update({
        where: { userId: settings.userId },
        data: { lastMorningAt: now },
      })
    }
  })
}

/** Evening reminder from 20:00 in the person's time zone, if no expense was logged today. */
export async function sendDailyReminders() {
  if (!isPushEnabled()) return
  const now = new Date()

  await forEachWithPush(async (settings, subscription) => {
    if (!settings.dailyReminder) return
    const { hour, todayStart } = calendar(now, settings.user.timeZone)
    if (hour !== EVENING) return
    if (settings.lastReminderAt && settings.lastReminderAt >= todayStart) return

    const count = await prisma.expense.count({
      where: {
        userId: settings.userId,
        deletedAt: null,
        occurredAt: { gte: todayStart },
      },
    })
    if (count > 0) return

    const sent = await sendPush(subscription, {
      title: 'Log today\'s spending?',
      body: "You haven't recorded any expenses today. A quick tap keeps your budget accurate.",
    })
    if (sent) {
      await prisma.notificationSettings.update({
        where: { userId: settings.userId },
        data: { lastReminderAt: now },
      })
    }
  })
}

/** Budget threshold alerts (80 / 90 / 100 %) — once per threshold per month. */
export async function sendThresholdAlerts() {
  if (!isPushEnabled()) return
  const now = new Date()

  await forEachWithPush(async (settings, subscription) => {
    const { month, thisMonth } = calendar(now, settings.user.timeZone)

    const [budget, expenses] = await Promise.all([
      budgetFor(settings.userId, month),
      prisma.expense.findMany({
        where: { userId: settings.userId, deletedAt: null, occurredAt: thisMonth },
      }),
    ])
    if (!budget) return
    const limit = exact(budget)

    const spent = totalOf(expenses)
    const pct = Math.floor((spent / limit) * 100)
    const thresholds = [
      { pct: 100, enabled: settings.threshold100, label: 'Budget fully used' },
      { pct: 90, enabled: settings.threshold90, label: '90% of budget used' },
      { pct: 80, enabled: settings.threshold80, label: '80% of budget used' },
    ].filter((t) => t.enabled && pct >= t.pct)

    if (thresholds.length === 0) return
    const highest = thresholds[0]!
    const alreadySent =
      settings.alertMonth === month && (settings.alertThreshold ?? 0) >= highest.pct
    if (alreadySent) return

    const sent = await sendPush(subscription, {
      title: 'Budget alert',
      body: `${highest.label} — ${formatMoney(spent, settings.user.currency)} of ${formatMoney(limit, settings.user.currency)} this month.`,
    })
    if (sent) {
      await prisma.notificationSettings.update({
        where: { userId: settings.userId },
        data: { alertMonth: month, alertThreshold: highest.pct },
      })
    }
  })
}

export function startNotificationJobs() {
  if (!isPushEnabled()) return
  // Twice an hour, since some time zones, such as India's, are off by half an hour. Each is sent once a day.
  cron.schedule('0,30 * * * *', () => runSafely('push', sendMorningDigests))
  cron.schedule('0,30 * * * *', () => runSafely('push', sendDailyReminders))
  cron.schedule('0 * * * *', () => runSafely('push', sendThresholdAlerts))
  console.log('[push] notification cron jobs scheduled')
}
