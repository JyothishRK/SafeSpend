/** The tools and prompts that Claude sees. Names, descriptions and hints follow Claude's connector review criteria. */
import { randomUUID } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { CallToolRequestSchema, type CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'
import { env } from '../env.js'
import { fromMajor, hasThreeDecimals, toMajor as major, toWire } from '../lib/amount.js'
import { MAX_MINOR } from '../lib/bounded.js'
import { FALLBACK_CATEGORY_ID } from '../lib/defaultCategories.js'
import { HttpError } from '../lib/errors.js'
import { MAINTENANCE_MESSAGE } from '../lib/maintenance.js'
import { prisma } from '../lib/prisma.js'
import { assertRoom } from '../lib/quota.js'
import { isCurrency } from '../lib/currencies.js'
import { settingsOf } from '../lib/settings.js'
import { columnsOf, exact, summed } from '../lib/storedAmount.js'
import { addDays, dayKey, isTimeZone, zonedInstant } from '../lib/zonedTime.js'
import { mcpWritesPerHour } from '../middleware/limits.js'
import { assertUniqueName, nextSortOrder } from '../routes/categories.js'
import { expenseBody, softDeleteCategory, toRow } from '../routes/expenses.js'
import { categoriesOf, currencyOf, getOverview, getSummary, inDays, namesFrom, view, type ExpenseRow } from './data.js'

const DUPLICATE_WINDOW_MS = 60_000
const HOUR = 3_600_000

const timeZone = z
  .string()
  .max(64)
  .refine(isTimeZone, 'Unknown time zone. Use a name such as Asia/Kolkata')
  .optional()
  .describe('IANA time zone that decides what "today" is, for this call only. Leave it out to use the one saved for the account.')
const day = z
  .string()
  .date('Expected yyyy-MM-dd')
  .refine((d) => d >= '2000-01-01' && d <= '2100-12-31', 'Choose a day between 2000 and 2100')
const amount = z
  .number()
  .min(0.001, 'Amount must be greater than 0')
  .max(MAX_MINOR / 100, 'Amount must be 10,000,000,000 or less')
  .describe('In main units of the account currency, such as 200 or 49.50. Up to three decimals in BHD, JOD, KWD, LYD, OMR and TND')
const title = z.string().trim().min(1, 'Title is empty').max(120)
const note = z.string().max(500)
const categoryName = z.string().max(60).describe('Category name, as list_categories gives it')
const paymentMethod = z.enum(['cash', 'upi', 'card', 'netbanking', 'wallet', 'other'])
/** UPI is a payment system of India. */
const usualMethod = (currency: string) => (currency === 'INR' ? 'upi' : 'card')
/** What Claude gave in main units, as SafeSpend counts it. */
function entered(value: number, currency: string) {
  if (value < 0.01 && !hasThreeDecimals(currency)) throw invalid('Amount must be greater than 0')
  return fromMajor(value, currency)
}

const reads = { readOnlyHint: true, destructiveHint: false, openWorldHint: false }
/** Only adds something new. */
const adds = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false }
/** Replaces or removes something, so Claude asks first. */
const changes = { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false }

/** Turns an expected problem into a tool error that Claude can read and act on. */
async function run(work: () => Promise<Record<string, unknown>>): Promise<CallToolResult> {
  try {
    const result = await work()
    return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result }
  } catch (err) {
    if (err instanceof HttpError) return problem(err.message)
    if (err instanceof z.ZodError) return problem(err.issues[0]?.message ?? 'Invalid input')
    console.error('[mcp]', err instanceof Error ? err.message : err)
    return problem('SafeSpend could not finish this and may not have saved it. Check list_expenses, then try again.')
  }
}
const problem = (text: string): CallToolResult => ({ content: [{ type: 'text', text }], isError: true })
const invalid = (message: string) => new HttpError('VALIDATION_ERROR', message)

const writes = new Map<string, number[]>()
setInterval(() => {
  for (const [id, times] of writes) if ((times.at(-1) ?? 0) < Date.now() - HOUR) writes.delete(id)
}, 60_000).unref()

/** Counted for each saved change, not each HTTP request, since one request can carry several calls. */
function countWrite(userId: string) {
  const times = (writes.get(userId) ?? []).filter((t) => t > Date.now() - HOUR)
  if (times.length >= mcpWritesPerHour) {
    throw new HttpError('RATE_LIMITED', `At most ${mcpWritesPerHour} changes an hour. Try again later`)
  }
  times.push(Date.now())
  writes.set(userId, times)
}

async function findCategory(userId: string, wanted: string | undefined) {
  const categories = await categoriesOf(userId)
  const name = wanted?.trim().toLowerCase()
  const category = name
    ? categories.find((c) => c.name.toLowerCase() === name)
    : (categories.find((c) => c.id === FALLBACK_CATEGORY_ID) ?? categories[0])
  if (!category) throw invalid(`No such category. Use one of: ${categories.map((c) => c.name).join(', ')}`)
  return { category, names: namesFrom(categories) }
}

const zoneFor = async (userId: string, given: string | undefined) => given ?? (await settingsOf(userId)).timeZone

/** Now for today, noon for an earlier day. */
function instantFor(date: string | undefined, zone: string): Date {
  const now = new Date()
  const today = dayKey(now, zone)
  if (date && date > today) throw invalid("Future dates aren't allowed")
  return !date || date === today ? now : zonedInstant(date, zone, 12)
}

/** What is left today, after a change. */
async function standing(userId: string, zone: string) {
  const o = (await getOverview(userId, zone)) as Record<string, unknown>
  return {
    currency: o.currency,
    spent_today: o.spent_today,
    ...(o.safe_left_today !== undefined && { safe_left_today: o.safe_left_today }),
  }
}

export function buildServer(userId: string) {
  const server = new McpServer(
    {
      name: 'safespend',
      title: 'SafeSpend',
      version: '1.4.0',
      websiteUrl: `${env.publicUrl}/connect.html`,
      icons: [
        { src: `${env.publicUrl}/icon.png`, mimeType: 'image/png', sizes: ['192x192'] },
        { src: `${env.publicUrl}/favicon.svg`, mimeType: 'image/svg+xml', sizes: ['any'] },
      ],
    },
    {
      instructions:
        "SafeSpend is the user's own expense tracker. A monthly budget becomes one number a day: what is safe to spend today. It records spending that already happened and never moves money. Amounts are in main units of the account currency. A new account starts with ten categories and no budget, and takes its currency and time zone from the browser it was opened in. If either is wrong for the user, update_settings changes it.",
    },
  )

  // ---------- Reading ----------
  server.registerTool(
    'get_overview',
    {
      title: "Today's overview",
      description:
        "Get today's expenses, what was spent today and this month, and, when a monthly budget is set, how much is still safe to spend today, left this month and saved so far.",
      inputSchema: { time_zone: timeZone },
      annotations: reads,
    },
    ({ time_zone }) => run(async () => getOverview(userId, await zoneFor(userId, time_zone))),
  )

  server.registerTool(
    'list_expenses',
    {
      title: 'List expenses',
      description:
        'List or search expenses between two days, newest first, with their ids. Without dates it covers the last 7 days.',
      inputSchema: {
        from: day.optional().describe('First day, yyyy-MM-dd'),
        to: day.optional().describe('Last day, yyyy-MM-dd'),
        category: categoryName.optional(),
        search: z.string().trim().min(1).max(100).optional().describe('Text in the title or note'),
        limit: z.number().int().min(1).max(100).default(50),
        time_zone: timeZone,
      },
      annotations: reads,
    },
    (input) =>
      run(async () => {
        const zone = await zoneFor(userId, input.time_zone)
        const to = input.to ?? dayKey(new Date(), zone)
        const from = input.from ?? addDays(to, -6)
        if (from > to) throw invalid('"from" must not be after "to"')
        const { category, names } = await findCategory(userId, input.category)
        const contains = input.search && { contains: input.search, mode: 'insensitive' as const }
        const where = {
          userId,
          deletedAt: null,
          occurredAt: inDays(from, to, zone),
          ...(input.category && { categoryId: category.id }),
          ...(contains && { OR: [{ title: contains }, { note: contains }] }),
        }
        const [rows, all, currency] = await Promise.all([
          prisma.expense.findMany({
            where,
            orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
            take: input.limit + 1,
          }),
          prisma.expense.aggregate({ where, _sum: { amount: true, mils: true }, _count: { _all: true } }),
          currencyOf(userId),
        ])
        const shown = rows.slice(0, input.limit)
        return {
          from,
          to,
          currency,
          total: major(summed(all._sum)),
          count: all._count._all,
          expenses: shown.map((e) => view(e, names, zone)),
          has_more: rows.length > input.limit,
        }
      }),
  )

  server.registerTool(
    'get_spending_summary',
    {
      title: 'Spending summary',
      description:
        'Total spending between two days by category, with the largest expenses and a comparison with the same number of days before. Without dates it covers this month so far.',
      inputSchema: {
        from: day.optional().describe('First day, yyyy-MM-dd'),
        to: day.optional().describe('Last day, yyyy-MM-dd'),
        time_zone: timeZone,
      },
      annotations: reads,
    },
    (input) =>
      run(async () => {
        const zone = await zoneFor(userId, input.time_zone)
        const to = input.to ?? dayKey(new Date(), zone)
        const from = input.from ?? `${to.slice(0, 7)}-01`
        if (from > to) throw invalid('"from" must not be after "to"')
        if (Date.parse(to) - Date.parse(from) > 366 * 86_400_000) throw invalid('Choose a range of up to a year')
        return getSummary(userId, from, to, zone)
      }),
  )

  server.registerTool(
    'list_categories',
    {
      title: 'List categories',
      description: "List the names of the user's expense categories.",
      inputSchema: {},
      annotations: reads,
    },
    () => run(async () => ({ categories: (await categoriesOf(userId)).map((c) => c.name) })),
  )

  server.registerTool(
    'list_recurring_expenses',
    {
      title: 'List recurring expenses',
      description: 'List expenses that SafeSpend records by itself on a schedule, such as rent or subscriptions, with the next date of each.',
      inputSchema: { time_zone: timeZone },
      annotations: reads,
    },
    ({ time_zone }) =>
      run(async () => {
        const [rules, categories, currency] = await Promise.all([
          prisma.recurringRule.findMany({ where: { userId, deletedAt: null }, orderBy: { nextRunAt: 'asc' }, take: 100 }),
          categoriesOf(userId),
          currencyOf(userId),
        ])
        const names = namesFrom(categories)
        const zone = await zoneFor(userId, time_zone)
        return { currency, recurring: rules.map((r) => ruleView(r, names, zone)) }
      }),
  )

  // ---------- Adding ----------
  server.registerTool(
    'add_expense',
    {
      title: 'Add expense',
      description:
        'Record one expense that was already paid. It does not pay anything. The same expense added again within a minute is taken for a retry and not saved twice.',
      inputSchema: {
        amount,
        title: title.describe('What it was for, such as "Lunch"'),
        category: categoryName.optional().describe(
          'Category name. A new account has Food, Transport, Shopping, Bills, Entertainment, Health, Travel, Investment, Groceries and Others. Defaults to Others.',
        ),
        date: day.optional().describe('Day it was spent, yyyy-MM-dd. Defaults to today. No future days.'),
        payment_method: paymentMethod.optional().describe('Defaults to upi in rupees, and to card in any other currency'),
        note: note.optional(),
        allow_duplicate: z
          .boolean()
          .default(false)
          .describe('Set to true to save a second, identical expense within the same minute.'),
        time_zone: timeZone,
      },
      annotations: adds,
    },
    (input) =>
      run(async () => {
        const [zone, { category, names }, currency] = await Promise.all([
          zoneFor(userId, input.time_zone),
          findCategory(userId, input.category),
          currencyOf(userId),
        ])
        const occurredAt = instantFor(input.date, zone)
        const body = expenseBody.parse({
          id: randomUUID(),
          ...toWire(entered(input.amount, currency)),
          title: input.title,
          note: input.note,
          categoryId: category.id,
          occurredAt: occurredAt.toISOString(),
          paymentMethod: input.payment_method ?? usualMethod(currency),
        })
        const row = toRow(userId, body)
        const spentOn = dayKey(occurredAt, zone)
        const twin = input.allow_duplicate
          ? null
          : await prisma.expense.findFirst({
              where: {
                userId,
                deletedAt: null,
                amount: row.amount,
                mils: row.mils,
                title: body.title,
                categoryId: body.categoryId,
                paymentMethod: body.paymentMethod,
                occurredAt: inDays(spentOn, spentOn, zone),
                createdAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
              },
            })
        if (!twin) {
          countWrite(userId)
          await assertRoom(userId, 'expense')
        }
        const saved = twin ?? (await prisma.expense.create({ data: row }))
        return {
          saved: !twin,
          ...(twin && { message: 'This looks like a repeat of an expense saved in the last minute, so it was not added again.' }),
          expense: view(saved, names, zone),
          ...(await standing(userId, zone)),
        }
      }),
  )

  server.registerTool(
    'create_category',
    {
      title: 'Create category',
      description: 'Create a new expense category with a name of the user\'s choice.',
      inputSchema: {
        name: z.string().trim().min(1, 'Name is empty').max(24, 'Use 24 characters or fewer'),
        icon: z.enum(ICONS).default('sparkles'),
        color: z.enum(COLORS).default('slate'),
      },
      annotations: adds,
    },
    ({ name, icon, color }) =>
      run(async () => {
        const existing = await categoriesOf(userId)
        if (existing.some((c) => c.name.toLowerCase() === name.toLowerCase())) throw invalid(`There is already a category named "${name}"`)
        if (existing.length >= 50) throw invalid('An account can have at most 50 categories')
        await assertUniqueName(userId, name)
        await assertRoom(userId, 'category')
        countWrite(userId)
        await prisma.category.create({
          data: { userId, id: randomUUID(), name, icon, color, sortOrder: await nextSortOrder(userId) },
        })
        return { created: true, categories: (await categoriesOf(userId)).map((c) => c.name) }
      }),
  )

  server.registerTool(
    'delete_category',
    {
      title: 'Delete category',
      description:
        'Delete a category. Its expenses and recurring expenses move to another category, "Others" by default. "Others" itself cannot be deleted.',
      inputSchema: {
        name: categoryName,
        reassign_to: categoryName.optional().describe('Where its expenses and recurring expenses move. Defaults to "Others".'),
      },
      annotations: changes,
    },
    ({ name, reassign_to }) =>
      run(async () => {
        const categories = await categoriesOf(userId)
        const find = (wanted: string) => categories.find((c) => c.name.toLowerCase() === wanted.trim().toLowerCase())
        const listNames = () => categories.map((c) => c.name).join(', ')
        const category = find(name)
        if (!category) throw invalid(`No such category. Use one of: ${listNames()}`)
        let targetId: string | undefined
        if (reassign_to) {
          const target = find(reassign_to)
          if (!target) throw invalid(`No such category. Use one of: ${listNames()}`)
          targetId = target.id
        }
        countWrite(userId)
        await softDeleteCategory(userId, category.id, targetId)
        return { deleted: true, name: category.name, categories: (await categoriesOf(userId)).map((c) => c.name) }
      }),
  )

  server.registerTool(
    'add_recurring_expense',
    {
      title: 'Add recurring expense',
      description:
        'Set up an expense that SafeSpend records by itself on a schedule, such as rent or a subscription. It only records it and does not pay anything.',
      inputSchema: {
        amount,
        title: title.describe('What it is for, such as "Rent"'),
        category: categoryName.optional(),
        frequency: z.enum(['daily', 'weekly', 'monthly']),
        every: z.number().int().min(1).max(12).default(1).describe('2 with weekly means every 2 weeks'),
        first_date: day.describe('Next day it is due, yyyy-MM-dd, today or later. It repeats from there.'),
        payment_method: paymentMethod.optional().describe('Defaults to upi in rupees, and to card in any other currency'),
        note: note.optional(),
        time_zone: timeZone,
      },
      annotations: adds,
    },
    (input) =>
      run(async () => {
        const zone = await zoneFor(userId, input.time_zone)
        const today = dayKey(new Date(), zone)
        if (input.first_date < today) throw invalid('"first_date" must be today or later')
        if (input.first_date > addDays(today, 366)) throw invalid('"first_date" must be within a year')
        const { category, names } = await findCategory(userId, input.category)
        await assertRoom(userId, 'recurringRule')
        // The hourly job counts on by the account's calendar, so the first day is on it too.
        const { currency, timeZone: home } = await settingsOf(userId)
        const cost = columnsOf(entered(input.amount, currency))
        const active = await prisma.recurringRule.findMany({ where: { userId, deletedAt: null }, take: 101 })
        if (active.length >= 100) throw invalid('An account can have at most 100 recurring expenses')
        const twin = active.find(
          (r) => r.title.toLowerCase() === input.title.toLowerCase() && r.amount === cost.amount && r.mils === cost.mils && r.frequency === input.frequency,
        )
        if (twin) {
          return { saved: false, message: 'The same recurring expense already exists.', recurring: ruleView(twin, names, zone) }
        }
        countWrite(userId)
        const nextRunAt = zonedInstant(input.first_date, home, 9)
        const rule = await prisma.recurringRule.create({
          data: {
            userId,
            ...cost,
            title: input.title,
            note: input.note ?? null,
            categoryId: category.id,
            paymentMethod: input.payment_method ?? usualMethod(currency),
            frequency: input.frequency,
            interval: input.every,
            dayOfWeek: input.frequency === 'weekly' ? new Date(input.first_date).getUTCDay() : null,
            dayOfMonth: input.frequency === 'monthly' ? Number(input.first_date.slice(8)) : null,
            nextRunAt,
            syncedAt: new Date(),
          },
        })
        return { saved: true, currency, recurring: ruleView(rule, names, home) }
      }),
  )

  // ---------- Changing ----------
  server.registerTool(
    'set_budget',
    {
      title: 'Set monthly budget',
      description:
        'Set or replace the total budget for a month. Later months keep using it until another is set. SafeSpend divides it into a daily amount.',
      inputSchema: {
        amount,
        month: z
          .string()
          .regex(/^20\d{2}-(0[1-9]|1[0-2])$/, 'Expected yyyy-MM')
          .optional()
          .describe('yyyy-MM. Defaults to this month.'),
        time_zone: timeZone,
      },
      annotations: changes,
    },
    (input) =>
      run(async () => {
        const zone = await zoneFor(userId, input.time_zone)
        const month = input.month ?? dayKey(new Date(), zone).slice(0, 7)
        const budget = entered(input.amount, await currencyOf(userId))
        countWrite(userId)
        await prisma.budget.upsert({
          where: { userId_month: { userId, month } },
          create: { userId, month, ...columnsOf(budget) },
          update: columnsOf(budget),
        })
        return { saved: true, month, budget: major(budget), ...(await standing(userId, zone)) }
      }),
  )

  server.registerTool(
    'update_settings',
    {
      title: 'Change currency or time zone',
      description:
        "Change the account's currency, its time zone, or both. The app shows the new currency too. Amounts already saved keep their numbers and are not converted. The time zone is for Claude, reminders, recurring expenses and exports. The app's own screens follow the clock of the device, and a sign-in on a new device sets the time zone to that device's. get_overview shows the current ones.",
      inputSchema: {
        currency: z.string().trim().max(10).optional().describe('ISO 4217 code, such as USD, EUR or INR'),
        time_zone: timeZone.describe('IANA time zone, such as America/New_York. It decides when a day starts.'),
      },
      annotations: changes,
    },
    (input) =>
      run(async () => {
        const currency = input.currency?.toUpperCase()
        if (currency !== undefined && !isCurrency(currency)) throw invalid('Unknown currency. Use its ISO 4217 code, such as USD')
        if (!currency && !input.time_zone) throw invalid('Nothing to change')
        const before = await settingsOf(userId)
        countWrite(userId)
        await prisma.user.update({ where: { id: userId }, data: { currency, timeZone: input.time_zone } })
        return {
          saved: true,
          before: { currency: before.currency, time_zone: before.timeZone },
          currency: currency ?? before.currency,
          time_zone: input.time_zone ?? before.timeZone,
          ...(currency && currency !== before.currency && { note: 'Amounts already saved were not converted. The budget may need a new amount.' }),
        }
      }),
  )

  server.registerTool(
    'update_expense',
    {
      title: 'Edit expense',
      description: 'Change one or more details of an existing expense by its id. Details that are left out stay as they are.',
      inputSchema: {
        id: z.guid('Not an expense id'),
        amount: amount.optional(),
        title: title.optional(),
        category: categoryName.optional(),
        date: day.optional(),
        payment_method: paymentMethod.optional(),
        note: note.optional().describe('An empty text removes the note'),
        time_zone: timeZone,
      },
      annotations: changes,
    },
    (input) =>
      run(async () => {
        const zone = await zoneFor(userId, input.time_zone)
        const old = await prisma.expense.findFirst({ where: { id: input.id, userId, deletedAt: null } })
        if (!old) throw new HttpError('NOT_FOUND', 'Expense not found')
        const { category, names } = await findCategory(userId, input.category)
        const data = {
          ...(input.amount !== undefined && columnsOf(entered(input.amount, await currencyOf(userId)))),
          ...(input.title !== undefined && { title: input.title }),
          ...(input.category !== undefined && { categoryId: category.id }),
          ...(input.date !== undefined && input.date !== dayKey(old.occurredAt, zone) && { occurredAt: instantFor(input.date, zone) }),
          ...(input.payment_method !== undefined && { paymentMethod: input.payment_method }),
          ...(input.note !== undefined && { note: input.note || null }),
        }
        if (Object.keys(data).length === 0) throw invalid('Nothing to change')
        const before = view(old, names, zone)
        countWrite(userId)
        const saved = (await prisma.expense.update({
          where: { id: old.id },
          data: { ...data, syncedAt: new Date() },
        })) as ExpenseRow
        return { saved: true, before, expense: view(saved, names, zone), ...(await standing(userId, zone)) }
      }),
  )

  server.registerTool(
    'delete_expense',
    {
      title: 'Delete expense',
      description: 'Delete one expense by its id.',
      inputSchema: { id: z.guid('Not an expense id') },
      annotations: changes,
    },
    ({ id }) =>
      run(async () => {
        const gone = await prisma.expense.updateMany({
          where: { id, userId, deletedAt: null },
          data: { deletedAt: new Date(), syncedAt: new Date() },
        })
        if (gone.count === 0) throw new HttpError('NOT_FOUND', 'Expense not found')
        return { deleted: true, id }
      }),
  )

  server.registerTool(
    'stop_recurring_expense',
    {
      title: 'Stop recurring expense',
      description: 'Stop a recurring expense by its id, so that no more are recorded. Expenses already recorded stay.',
      inputSchema: { id: z.guid('Not a recurring expense id') },
      annotations: changes,
    },
    ({ id }) =>
      run(async () => {
        const gone = await prisma.recurringRule.updateMany({
          where: { id, userId, deletedAt: null },
          data: { deletedAt: new Date(), active: false, syncedAt: new Date() },
        })
        if (gone.count === 0) throw new HttpError('NOT_FOUND', 'Recurring expense not found')
        return { stopped: true, id }
      }),
  )

  // ---------- Ready-made starting points ----------
  const prompt = (name: string, heading: string, description: string, text: string) =>
    server.registerPrompt(name, { title: heading, description }, () => ({
      messages: [{ role: 'user', content: { type: 'text', text } }],
    }))
  prompt('set_up', 'Set up SafeSpend', 'Set a budget and recurring bills for a new account', 'Help me set up SafeSpend. Check that my currency and time zone are right, and ask me for my monthly budget and any regular bills such as rent or subscriptions, then save them and show what I can safely spend today.')
  prompt('daily_check_in', 'Daily check-in', "Log today's spending and see what is left", "Let's do my SafeSpend check-in. Show today's expenses, ask what is missing, add it, and tell me what is still safe to spend today.")
  prompt('monthly_review', 'Monthly review', 'See where the money went this month', 'Review my SafeSpend spending this month: the biggest categories, what changed from the period before, and whether I am on track with my budget.')

  // The tools stay listed, so that Claude keeps the connector and can tell people what is going on.
  if (env.maintenance) {
    server.server.setRequestHandler(CallToolRequestSchema, () => problem(`${MAINTENANCE_MESSAGE} Nothing was read, saved or changed. Tell the user, and do not try again right away.`))
  }
  return server
}

const ICONS = ['utensils', 'pizza', 'coffee', 'car', 'bus', 'fuel', 'shopping-bag', 'shopping-cart', 'shirt', 'receipt', 'home', 'wifi', 'phone', 'clapperboard', 'gamepad', 'music', 'party', 'heart-pulse', 'dumbbell', 'plane', 'trending-up', 'banknote', 'hand-coins', 'gift', 'book', 'graduation-cap', 'briefcase', 'wrench', 'dog', 'baby', 'sparkles', 'more-horizontal'] as const
const COLORS = ['orange', 'blue', 'purple', 'pink', 'red', 'amber', 'teal', 'indigo', 'lime', 'cyan', 'rose', 'slate'] as const

interface Rule {
  id: string
  title: string
  amount: number
  mils: number
  categoryId: string
  frequency: string
  interval: number
  nextRunAt: Date
  active: boolean
}
function ruleView(r: Rule, names: Map<string, string>, zone: string) {
  return {
    id: r.id,
    title: r.title,
    amount: major(exact(r)),
    category: names.get(r.categoryId) ?? 'Others',
    frequency: r.frequency,
    every: r.interval,
    next_date: dayKey(r.nextRunAt, zone),
    paused: !r.active,
  }
}
