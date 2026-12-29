/** Reads for the MCP tools. Everything is limited to one user, and days follow a named time zone. */
import { prisma } from '../lib/prisma.js'
import { settingsOf } from '../lib/settings.js'
import { floorAmount, fromMajor, sumOf, tidy, toMajor as major } from '../lib/amount.js'
import { exact, summed, totalOf } from '../lib/storedAmount.js'
import { addDays, dayKey, daysInMonthOf, zonedInstant } from '../lib/zonedTime.js'
import { budgetFor } from '../routes/budget.js'

export interface ExpenseRow {
  id: string
  amount: number
  mils: number
  title: string
  note: string | null
  categoryId: string
  occurredAt: Date
  paymentMethod: string
}

export const categoriesOf = (userId: string) =>
  prisma.category.findMany({ where: { userId, deletedAt: null }, orderBy: { sortOrder: 'asc' } })

export const namesFrom = (list: { id: string; name: string }[]) =>
  new Map<string, string>(list.map((c) => [c.id, c.name]))

export const currencyOf = async (userId: string) => (await settingsOf(userId)).currency

export function view(e: ExpenseRow, names: Map<string, string>, zone: string) {
  return {
    id: e.id,
    title: e.title,
    amount: major(exact(e)),
    category: names.get(e.categoryId) ?? 'Others',
    date: dayKey(e.occurredAt, zone),
    time: e.occurredAt.toLocaleTimeString('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' }),
    payment_method: e.paymentMethod,
    ...(e.note && { note: e.note }),
  }
}

export const inDays = (from: string, to: string, zone: string) => ({
  gte: zonedInstant(from, zone),
  lt: zonedInstant(addDays(to, 1), zone),
})

export async function getOverview(userId: string, zone: string, now = new Date()) {
  const today = dayKey(now, zone)
  const month = today.slice(0, 7)
  const days = daysInMonthOf(today)
  const date = Number(today.slice(8))
  const [rows, budgetRow, names, currency] = await Promise.all([
    prisma.expense.findMany({
      where: {
        userId,
        deletedAt: null,
        occurredAt: {
          gte: zonedInstant(`${month}-01`, zone),
          lt: zonedInstant(addDays(`${month}-01`, days), zone),
        },
      },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    }),
    budgetFor(userId, month),
    categoriesOf(userId).then(namesFrom),
    currencyOf(userId),
  ])
  const todays = rows.filter((e) => dayKey(e.occurredAt, zone) === today)
  const spentMonth = totalOf(rows)
  const spentToday = totalOf(todays)
  const base = {
    date: today,
    time_zone: zone,
    currency,
    spent_today: major(spentToday),
    spent_this_month: major(spentMonth),
    days_left_in_month: days - date + 1,
    today: todays.map((e) => view(e, names, zone)),
  }
  if (!budgetRow) {
    return { ...base, budget: null, next_step: 'No monthly budget is set yet. set_budget turns one into a daily amount that is safe to spend.' }
  }
  // Same rules as getBudgetSummary in the app's src/shared/lib/budget.ts.
  const budget = exact(budgetRow)
  const before = tidy(spentMonth - spentToday)
  const safeToday = Math.max(0, floorAmount((budget - before) / (days - date + 1), currency))
  // At least one expense from a day before today — otherwise every day since
  // the 1st with no spend would look like savings for a brand new budget.
  const hasHistory = rows.length > todays.length
  return {
    ...base,
    budget: major(budget),
    safe_left_today: major(Math.max(0, safeToday - spentToday)),
    left_this_month: major(tidy(budget - spentMonth)),
    ...(hasHistory && {
      saved_so_far: major(floorAmount(budget / days, currency) * (date - 1) - before),
    }),
  }
}


/** Totals by category for a range, next to the same number of days just before it. */
export async function getSummary(userId: string, from: string, to: string, zone: string) {
  const length = Math.round((Date.parse(to) - Date.parse(from)) / 86_400_000) + 1
  const before = { from: addDays(from, -length), to: addDays(from, -1) }
  const totals = (range: { from: string; to: string }) =>
    prisma.expense.groupBy({
      by: ['categoryId'],
      where: { userId, deletedAt: null, occurredAt: inDays(range.from, range.to, zone) },
      _sum: { amount: true, mils: true },
      _count: { _all: true },
    })
  const [now, then, largest, names, currency] = await Promise.all([
    totals({ from, to }),
    totals(before),
    prisma.expense.findMany({
      where: { userId, deletedAt: null, occurredAt: inDays(from, to, zone) },
      orderBy: [{ amount: 'desc' }, { mils: 'desc' }, { id: 'desc' }],
      take: 5,
    }),
    // Deleted categories too: old expenses may still name them.
    prisma.category.findMany({ where: { userId } }).then(namesFrom),
    currencyOf(userId),
  ])
  const sum = (list: typeof now) => sumOf(list.map((c) => summed(c._sum)))
  const total = sum(now)
  const previous = sum(then)
  const earlier = new Map<string, number>(then.map((c) => [c.categoryId, summed(c._sum)]))
  return {
    from,
    to,
    currency,
    total: major(total),
    expense_count: now.reduce((s, c) => s + c._count._all, 0),
    average_per_day: major(fromMajor(total / length / 100, currency)),
    previous_period: { ...before, total: major(previous) },
    by_category: now
      .map((c) => ({
        category: names.get(c.categoryId) ?? 'Others',
        total: major(summed(c._sum)),
        share_percent: total > 0 ? Math.round((summed(c._sum) / total) * 100) : 0,
        previous_total: major(earlier.get(c.categoryId) ?? 0),
      }))
      .sort((a, b) => b.total - a.total),
    largest: largest.map((e) => view(e, names, zone)),
  }
}
