/**
 * MCP endpoint (Streamable HTTP, stateless): one server and transport for each request, so
 * nothing is kept between calls and a restart loses nothing.
 */
import { randomUUID } from 'node:crypto'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { z } from 'zod'
import { env } from '../env.js'
import { FALLBACK_CATEGORY_ID } from '../lib/defaultCategories.js'
import { HttpError } from '../lib/errors.js'
import { prisma } from '../lib/prisma.js'
import { verifyMcpToken } from '../lib/tokens.js'
import { addDays, dayKey, daysInMonthOf, isTimeZone, zonedInstant } from '../lib/zonedTime.js'
import { rateLimit } from '../middleware/rateLimit.js'
import { expenseBody, toRow } from './expenses.js'
import { MCP_URL, RESOURCE_METADATA_URL } from './oauth.js'

const DUPLICATE_WINDOW_MS = 60_000
const rupees = (minor: number) => minor / 100

const timeZone = z
  .string()
  .refine(isTimeZone, 'Unknown time zone')
  .default(env.timeZone)
  .describe(`IANA time zone that decides what "today" is. Default ${env.timeZone}.`)
const day = z
  .string()
  .date('Expected yyyy-MM-dd')
  .refine((d) => d >= '2000-01-01' && d <= '2100-12-31', 'Choose a day between 2000 and 2100')

function requireMcpAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  try {
    if (!header?.startsWith('Bearer ')) throw new Error('missing')
    req.userId = verifyMcpToken(header.slice(7), MCP_URL)
  } catch {
    res
      .status(401)
      .set(
        'WWW-Authenticate',
        `Bearer ${header ? 'error="invalid_token", ' : ''}resource_metadata="${RESOURCE_METADATA_URL}", scope="expenses"`,
      )
      .json({ error: { code: 'UNAUTHORIZED', message: 'Sign in to SafeSpend first' } })
    return
  }
  next()
}

type Row = { id: string; amount: number; title: string; note: string | null; categoryId: string; occurredAt: Date; paymentMethod: string }

const categoriesOf = (userId: string) =>
  prisma.category.findMany({ where: { userId, deletedAt: null }, orderBy: { sortOrder: 'asc' } })

function view(e: Row, names: Map<string, string>, zone: string) {
  return {
    id: e.id,
    title: e.title,
    amount: rupees(e.amount),
    category: names.get(e.categoryId) ?? 'Others',
    date: dayKey(e.occurredAt, zone),
    time: e.occurredAt.toLocaleTimeString('en-GB', { timeZone: zone, hour: '2-digit', minute: '2-digit' }),
    payment_method: e.paymentMethod,
    ...(e.note && { note: e.note }),
  }
}

async function namesOf(userId: string) {
  return new Map<string, string>((await categoriesOf(userId)).map((c) => [c.id, c.name]))
}

async function currencyOf(userId: string) {
  return (await prisma.user.findUnique({ where: { id: userId } }))?.currency ?? 'INR'
}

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
    prisma.budget.findUnique({ where: { userId_month: { userId, month } } }),
    namesOf(userId),
    currencyOf(userId),
  ])
  const todays = rows.filter((e) => dayKey(e.occurredAt, zone) === today)
  const sum = (list: { amount: number }[]) => list.reduce((s, e) => s + e.amount, 0)
  const spentMonth = sum(rows)
  const spentToday = sum(todays)
  const base = {
    date: today,
    currency,
    spent_today: rupees(spentToday),
    spent_this_month: rupees(spentMonth),
    days_left_in_month: days - date + 1,
    today: todays.map((e) => view(e, names, zone)),
  }
  if (!budgetRow) return { ...base, budget: null }
  // Same rules as getBudgetSummary in the app's src/shared/lib/budget.ts.
  const budget = budgetRow.amount
  const before = spentMonth - spentToday
  const safeToday = Math.max(0, Math.floor((budget - before) / (days - date + 1)))
  return {
    ...base,
    budget: rupees(budget),
    safe_left_today: rupees(Math.max(0, safeToday - spentToday)),
    left_this_month: rupees(budget - spentMonth),
    saved_so_far: rupees(Math.floor(budget / days) * (date - 1) - before),
  }
}

/** Turns an expected problem into a tool error that Claude can read and act on. */
async function run(work: () => Promise<Record<string, unknown>>): Promise<CallToolResult> {
  try {
    const result = await work()
    return { content: [{ type: 'text', text: JSON.stringify(result) }], structuredContent: result }
  } catch (err) {
    const known = err instanceof HttpError || err instanceof z.ZodError
    if (!known) console.error('[mcp]', err)
    const text =
      err instanceof z.ZodError ? (err.issues[0]?.message ?? 'Invalid input') : known ? err.message : 'SafeSpend had a problem. Try again.'
    return { content: [{ type: 'text', text }], isError: true }
  }
}

function buildServer(userId: string) {
  const server = new McpServer(
    { name: 'safespend', title: 'SafeSpend', version: '1.0.0' },
    {
      instructions:
        "SafeSpend is the user's personal expense tracker. Amounts are in the account's currency, in main units (rupees, not paise). Add an expense only when the user says they spent something.",
    },
  )

  server.registerTool(
    'get_overview',
    {
      title: "Today's overview",
      description:
        "Get today's expenses, what was spent today and this month, and, when a monthly budget is set, how much is still safe to spend today, left this month and saved so far.",
      inputSchema: { time_zone: timeZone },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ time_zone }) => run(() => getOverview(userId, time_zone)),
  )

  server.registerTool(
    'list_expenses',
    {
      title: 'List expenses',
      description: 'List expenses between two days, newest first, with their ids. Without dates it lists the last 7 days.',
      inputSchema: {
        from: day.optional().describe('First day, yyyy-MM-dd'),
        to: day.optional().describe('Last day, yyyy-MM-dd'),
        limit: z.number().int().min(1).max(100).default(50),
        time_zone: timeZone,
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    (input) =>
      run(async () => {
        const to = input.to ?? dayKey(new Date(), input.time_zone)
        const from = input.from ?? addDays(to, -6)
        if (from > to) throw new HttpError('VALIDATION_ERROR', '"from" must not be after "to"')
        const [rows, names, currency] = await Promise.all([
          prisma.expense.findMany({
            where: {
              userId,
              deletedAt: null,
              occurredAt: { gte: zonedInstant(from, input.time_zone), lt: zonedInstant(addDays(to, 1), input.time_zone) },
            },
            orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
            take: input.limit + 1,
          }),
          namesOf(userId),
          currencyOf(userId),
        ])
        return {
          from,
          to,
          currency,
          expenses: rows.slice(0, input.limit).map((e) => view(e, names, input.time_zone)),
          has_more: rows.length > input.limit,
        }
      }),
  )

  server.registerTool(
    'list_categories',
    {
      title: 'List categories',
      description: "List the names of the user's expense categories, for use in add_expense.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () => run(async () => ({ categories: (await categoriesOf(userId)).map((c) => c.name) })),
  )

  server.registerTool(
    'add_expense',
    {
      title: 'Add expense',
      description:
        'Save one expense the user made. Call it once for each expense. An identical one added within the last minute is taken for a retry and not saved twice.',
      inputSchema: {
        amount: z
          .number()
          .positive('Amount must be greater than 0')
          .max(10_000_000)
          .describe('In main units, such as 200 or 49.50'),
        title: z.string().trim().min(1).max(120).describe('What it was for, such as "Lunch"'),
        category: z
          .string()
          .optional()
          .describe('Category name, usually one of Food, Groceries, Transport, Shopping, Bills, Entertainment, Health, Travel, Investment, Others. Defaults to Others.'),
        date: day.optional().describe('Day it was spent, yyyy-MM-dd. Leave out for now. No future days.'),
        payment_method: z.enum(['cash', 'upi', 'card', 'netbanking', 'wallet', 'other']).default('upi'),
        note: z.string().max(500).optional(),
        allow_duplicate: z
          .boolean()
          .default(false)
          .describe('True only if the user says they really spent the same amount on the same thing twice.'),
        time_zone: timeZone,
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    (input) =>
      run(async () => {
        const now = new Date()
        const today = dayKey(now, input.time_zone)
        if (input.date && input.date > today) throw new HttpError('VALIDATION_ERROR', "Future dates aren't allowed")
        const categories = await categoriesOf(userId)
        const wanted = input.category?.trim().toLowerCase()
        const category = wanted
          ? categories.find((c) => c.name.toLowerCase() === wanted)
          : (categories.find((c) => c.id === FALLBACK_CATEGORY_ID) ?? categories[0])
        if (!category) {
          throw new HttpError('VALIDATION_ERROR', `No such category. Use one of: ${categories.map((c) => c.name).join(', ')}`)
        }
        const occurredAt = !input.date || input.date === today ? now : zonedInstant(input.date, input.time_zone, 12)
        const body = expenseBody.parse({
          id: randomUUID(),
          amount: Math.round(input.amount * 100),
          title: input.title,
          note: input.note,
          categoryId: category.id,
          occurredAt: occurredAt.toISOString(),
          paymentMethod: input.payment_method,
        })
        const spentOn = dayKey(occurredAt, input.time_zone)
        const names = new Map<string, string>(categories.map((c) => [c.id, c.name]))
        const twin = input.allow_duplicate
          ? null
          : await prisma.expense.findFirst({
              where: {
                userId,
                deletedAt: null,
                amount: body.amount,
                title: body.title,
                categoryId: body.categoryId,
                paymentMethod: body.paymentMethod,
                occurredAt: {
                  gte: zonedInstant(spentOn, input.time_zone),
                  lt: zonedInstant(addDays(spentOn, 1), input.time_zone),
                },
                createdAt: { gte: new Date(now.getTime() - DUPLICATE_WINDOW_MS) },
              },
            })
        const saved = twin ?? (await prisma.expense.create({ data: toRow(userId, body) }))
        const { safe_left_today, spent_today, currency } = (await getOverview(userId, input.time_zone)) as Record<string, unknown>
        return {
          saved: !twin,
          ...(twin && { message: 'This looks like a repeat of an expense saved in the last minute, so it was not added again.' }),
          expense: view(saved, names, input.time_zone),
          currency,
          spent_today,
          ...(safe_left_today !== undefined && { safe_left_today }),
        }
      }),
  )

  server.registerTool(
    'delete_expense',
    {
      title: 'Delete expense',
      description: 'Delete one expense by its id, for example to undo a wrong entry. Get the id from add_expense, get_overview or list_expenses.',
      inputSchema: { id: z.string().uuid() },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
    },
    ({ id }) =>
      run(async () => {
        const gone = await prisma.expense.updateMany({ where: { id, userId, deletedAt: null }, data: { deletedAt: new Date() } })
        if (gone.count === 0) throw new HttpError('NOT_FOUND', 'Expense not found')
        return { deleted: true, id }
      }),
  )

  return server
}

export const mcpRouter = Router()

mcpRouter.post('/', requireMcpAuth, rateLimit(120, 60_000, (req) => req.userId), async (req, res) => {
  const server = buildServer(req.userId)
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => {
    void transport.close()
    void server.close()
  })
  await server.connect(transport)
  await transport.handleRequest(req, res, req.body)
})

// Stateless: no event stream to open and no session to end. A sign-in is still asked for first.
mcpRouter.all('/', requireMcpAuth, (_req, res) => {
  res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null })
})
