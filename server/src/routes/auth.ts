import type { Prisma } from '@prisma/client'
import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { env } from '../env.js'
import { amountMinor, boundedArray, dueAt, idText, styleText, uuidText } from '../lib/bounded.js'
import { currencyForZone, isCurrency } from '../lib/currencies.js'
import { DEFAULT_CATEGORIES } from '../lib/defaultCategories.js'
import { HttpError, ok } from '../lib/errors.js'
import { checkLogin, hashPassword } from '../lib/password.js'
import { canSendMail, sendMail } from '../lib/mail.js'
import { prisma } from '../lib/prisma.js'
import { QUOTAS } from '../lib/quota.js'
import { dayOfMonthAt } from '../lib/recurring.js'
import { forgetSessions } from '../lib/sessions.js'
import { newOpaqueToken, sha256, signAccessToken } from '../lib/tokens.js'
import { isTimeZone } from '../lib/zonedTime.js'
import { clientIp } from '../middleware/rateLimit.js'
import * as limits from '../middleware/limits.js'

const REFRESH_COOKIE = 'refresh_token'
const COOKIE_PATH = '/api/v1/auth'
/** A just-rotated token stays usable this long, so a client that lost the
 * rotation response (iOS suspend, flaky network) can retry without a logout. */
const ROTATION_GRACE_MS = 2 * 60_000

const credentials = {
  name: z.string().trim().min(2, 'Enter your name').max(80, 'Use at most 80 characters for the name'),
  email: z.string().email('Enter a valid email address').toLowerCase(),
  password: z
    .string()
    .min(8, 'Use at least 8 characters for the password')
    .max(200, 'Use at most 200 characters for the password'),
}

/** As the browser reports it. One that this server does not know becomes null: it must not stop a sign-up. */
const reportedZone = z.string().max(64).refine(isTimeZone).nullish().catch(null)

export const registerSchema = z.object({
  ...credentials,
  timeZone: reportedZone,
  /** What a guest already used. Otherwise it follows from the time zone. */
  currency: z.string().refine(isCurrency, 'Unknown currency').optional(),
})
const loginSchema = z.object({ email: credentials.email, password: z.string().min(1).max(200) })

const PAYMENT_METHODS = ['cash', 'upi', 'card', 'netbanking', 'wallet', 'other'] as const
/** Guest entries were never limited in length. One long note must not stop someone from opening an account. */
const cut = (max: number) => z.string().transform((s) => s.slice(0, max))

const snapshotSchema = z.object({
  expenses: boundedArray(
    z.object({
      id: uuidText,
      amount: amountMinor,
      title: cut(120).pipe(z.string().min(1)),
      note: cut(500).optional(),
      categoryId: idText,
      occurredAt: z.string().datetime(),
      paymentMethod: z.enum(PAYMENT_METHODS).catch('other'),
      merchant: cut(120).optional(),
      location: cut(120).optional(),
      isRecurring: z.boolean(),
      recurringRuleId: idText.optional(),
      createdAt: z.string().datetime(),
      updatedAt: z.string().datetime(),
    }),
    10_000,
  ),
  categories: boundedArray(
    z.object({
      id: idText,
      name: cut(60).pipe(z.string().min(1)),
      icon: styleText,
      color: styleText,
      isDefault: z.boolean(),
      sortOrder: z.number().int().min(-1_000_000).max(1_000_000).catch(0),
    }),
    QUOTAS.category,
  ),
  budgets: boundedArray(
    z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), amount: amountMinor }),
    600,
  ),
  recurringRules: boundedArray(
      z.object({
        id: uuidText,
        amount: amountMinor,
        title: cut(120).pipe(z.string().min(1)),
        note: cut(500).optional(),
        categoryId: idText,
        paymentMethod: z.enum(PAYMENT_METHODS).catch('other'),
        merchant: cut(120).optional(),
        frequency: z.enum(['daily', 'weekly', 'monthly']),
        interval: z.number().int().min(1).max(12),
        dayOfWeek: z.number().int().min(0).max(6).optional(),
        dayOfMonth: z.number().int().min(1).max(31).optional(),
        nextRunAt: dueAt,
        lastRunAt: z.string().datetime().optional(),
        active: z.boolean(),
        createdAt: z.string().datetime(),
        updatedAt: z.string().datetime(),
      }),
      QUOTAS.recurringRule,
    ).default([]),
})

function publicUser(u: { id: string; name: string; email: string; currency: string }) {
  return { id: u.id, name: u.name, email: u.email, currency: u.currency }
}

/**
 * Shared Set-Cookie / clearCookie attrs. Prod uses SameSite=None + Secure so
 * the refresh cookie is sent on cross-site XHR (FE and API are separate
 * onrender.com hosts on the Public Suffix List). clearCookie must mirror
 * path/sameSite/secure/httpOnly or browsers leave a zombie cookie.
 */
export function cookieOpts(includeMaxAge: boolean) {
  const base = {
    httpOnly: true as const,
    secure: env.isProd,
    sameSite: (env.isProd ? 'none' : 'lax') as 'none' | 'lax',
    path: COOKIE_PATH,
  }
  return includeMaxAge ? { ...base, maxAge: env.refreshTokenTtlMs } : base
}

/** Body first, cookie fallback for older clients (a stale cookie must not beat a valid body token). */
function presentedRefreshToken(req: Request): string | undefined {
  const body = (req.body as { refreshToken?: unknown } | undefined)?.refreshToken
  if (typeof body === 'string' && body) return body
  const cookie = req.cookies?.[REFRESH_COOKIE] as unknown
  return typeof cookie === 'string' && cookie ? cookie : undefined
}

function setRefreshCookie(res: Response, token: string) {
  res.cookie(REFRESH_COOKIE, token, cookieOpts(true))
}

/** Create session row + refresh token family + access token, set cookie. */
async function issueSession(
  req: Request,
  res: Response,
  user: { id: string; email: string },
) {
  const familyId = crypto.randomUUID()
  const { token, hash } = newOpaqueToken()
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hash,
      familyId,
      expiresAt: new Date(Date.now() + env.refreshTokenTtlMs),
    },
  })
  // The session has the family's id, so that removing it signs that device out.
  await prisma.session.create({
    data: {
      id: familyId,
      userId: user.id,
      ip: clientIp(req),
      userAgent: req.headers['user-agent']?.slice(0, 255),
      deviceName: req.headers['user-agent']?.split(/[/(]/)[0]?.trim().slice(0, 60),
    },
  })
  setRefreshCookie(res, token)
  return { accessToken: signAccessToken({ sub: user.id, email: user.email, sid: familyId }), refreshToken: token }
}

type NewUser = Omit<z.infer<typeof registerSchema>, 'password'> & { passwordHash: string }

/**
 * Hashes the password for createUser. Call it before opening a transaction: on a small server a hash can
 * take a second, and a few sign-ups at once would keep their connections past the transaction's time limit.
 */
export async function withPasswordHash<T extends { password: string }>({ password, ...rest }: T) {
  return { ...rest, passwordHash: await hashPassword(password) }
}

/** `db` is the transaction client during guest upgrade so the account and its
 * imported rows commit together — a failed import must not leave a bare user. */
export async function createUser(input: NewUser, db: Prisma.TransactionClient = prisma) {
  const existing = await db.user.findUnique({ where: { email: input.email } })
  if (existing) throw new HttpError('CONFLICT', 'An account with this email already exists')
  return db.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash: input.passwordHash,
      timeZone: input.timeZone,
      // An app version from before this sends neither, and shows rupees: the database's default.
      currency: input.currency ?? (input.timeZone === undefined ? undefined : currencyForZone(input.timeZone ?? undefined)),
      notificationSettings: { create: {} },
    },
  })
}

export const authRouter = Router()

authRouter.post('/register', limits.signUps, async (req, res) => {
  const user = await createUser(await withPasswordHash(registerSchema.parse(req.body)))
  await prisma.category.createMany({
    data: DEFAULT_CATEGORIES.map((c) => ({ ...c, userId: user.id })),
  })
  const tokens = await issueSession(req, res, user)
  ok(res, { user: publicUser(user), ...tokens }, 201)
})

// Guest → account: same as register, but imports the device's local data.
authRouter.post('/guest/upgrade', limits.signUps, async (req, res) => {
  const input = registerSchema.extend({ snapshot: snapshotSchema }).parse(req.body)
  const { snapshot } = input
  const account = await withPasswordHash(input)

  const categories = snapshot.categories.length
    ? snapshot.categories
    : DEFAULT_CATEGORIES.map((c) => ({ ...c }))
  const categoryIds = new Set(categories.map((c) => c.id))

  const { user, imported } = await prisma.$transaction(async (tx) => {
    const created = await createUser(account, tx)
    await tx.category.createMany({ data: categories.map((c) => ({ ...c, userId: created.id })) })
    const validExpenses = snapshot.expenses.filter((e) => categoryIds.has(e.categoryId))
    await tx.expense.createMany({
      data: validExpenses.map((e) => ({
        ...e,
        userId: created.id,
        occurredAt: new Date(e.occurredAt),
        createdAt: new Date(e.createdAt),
        updatedAt: new Date(e.updatedAt),
      })),
    })
    await tx.budget.createMany({
      data: snapshot.budgets.map((b) => ({ ...b, userId: created.id })),
    })
    const validRules = snapshot.recurringRules.filter((r) => categoryIds.has(r.categoryId))
    await tx.recurringRule.createMany({
      data: validRules.map((r) => ({
        ...r,
        userId: created.id,
        dayOfMonth:
          r.dayOfMonth ??
          (r.frequency === 'monthly' ? dayOfMonthAt(new Date(r.nextRunAt), created.timeZone ?? env.timeZone) : null),
        nextRunAt: new Date(r.nextRunAt),
        lastRunAt: r.lastRunAt ? new Date(r.lastRunAt) : null,
        createdAt: new Date(r.createdAt),
        updatedAt: new Date(r.updatedAt),
      })),
    })
    return {
      user: created,
      imported: {
        expenses: validExpenses.length,
        categories: categories.length,
        budgets: snapshot.budgets.length,
        recurringRules: validRules.length,
      },
    }
    // Years of guest entries take a while on a small server. Prisma's default of 5 s would undo them all.
  }, { timeout: 30_000 })

  const tokens = await issueSession(req, res, user)
  ok(res, { user: publicUser(user), ...tokens, imported }, 201)
})

authRouter.post('/login', limits.passwordAttempts, async (req, res) => {
  const input = loginSchema.parse(req.body)
  const user = await prisma.user.findUnique({ where: { email: input.email } })
  const matches = await checkLogin(input.password, user?.passwordHash)
  if (!user || !matches) {
    throw new HttpError('UNAUTHORIZED', 'Incorrect email or password')
  }
  const tokens = await issueSession(req, res, user)
  ok(res, { user: publicUser(user), ...tokens })
})

authRouter.post('/refresh', limits.tokenRefresh, async (req, res) => {
  const presented = presentedRefreshToken(req)
  if (!presented) throw new HttpError('UNAUTHORIZED', 'No refresh token')

  const row = await prisma.refreshToken.findUnique({
    where: { tokenHash: sha256(presented) },
    include: { user: true },
  })
  if (!row || row.expiresAt < new Date()) throw new HttpError('UNAUTHORIZED', 'Invalid refresh token')

  const inGrace =
    !!row.replacedBy && !!row.revokedAt && Date.now() - row.revokedAt.getTime() < ROTATION_GRACE_MS

  // Reuse of a rotated/revoked token outside the grace window ⇒ theft signal: kill the whole family.
  if ((row.revokedAt || row.replacedBy) && !inGrace) {
    await prisma.refreshToken.updateMany({
      where: { userId: row.userId, familyId: row.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    forgetSessions()
    throw new HttpError('UNAUTHORIZED', 'Refresh token reuse detected — please log in again')
  }

  const { token, hash } = newOpaqueToken()
  const newRow = {
    userId: row.userId,
    tokenHash: hash,
    familyId: row.familyId,
    expiresAt: new Date(Date.now() + env.refreshTokenTtlMs),
  }
  if (inGrace) {
    // Family already fully revoked (logout / reset / theft) ⇒ grace must not resurrect it.
    const live = await prisma.refreshToken.count({ where: { userId: row.userId, familyId: row.familyId, revokedAt: null } })
    if (!live) throw new HttpError('UNAUTHORIZED', 'Invalid refresh token')
    await prisma.refreshToken.create({ data: newRow })
  } else {
    await prisma.$transaction([
      prisma.refreshToken.create({ data: newRow }),
      prisma.refreshToken.update({
        where: { id: row.id },
        data: { revokedAt: new Date(), replacedBy: hash },
      }),
    ])
  }
  setRefreshCookie(res, token)
  ok(res, { accessToken: signAccessToken({ sub: row.userId, email: row.user.email, sid: row.familyId }), refreshToken: token })
})

authRouter.post('/logout', async (req, res) => {
  const presented = presentedRefreshToken(req)
  if (presented) {
    const row = await prisma.refreshToken.findUnique({ where: { tokenHash: sha256(presented) } })
    if (row) {
      await prisma.refreshToken.updateMany({
        where: { userId: row.userId, familyId: row.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      forgetSessions()
    }
  }
  res.clearCookie(REFRESH_COOKIE, cookieOpts(false))
  res.status(204).end()
})

/** Mails a reset link if the email has an account. Used here and by the connector's own page. */
export async function requestPasswordReset(body: unknown) {
  const { email } = z.object({ email: credentials.email }).parse(body)
  // Said plainly to everyone, whether or not the email has an account: no link would ever come.
  if (env.isProd && !canSendMail()) {
    throw new HttpError('UNAVAILABLE', "Password reset by email isn't available yet")
  }
  const user = await prisma.user.findUnique({ where: { email } })
  if (user) {
    const { token, hash } = newOpaqueToken()
    await prisma.passwordResetToken.create({
      data: {
        userId: user.id,
        tokenHash: hash,
        expiresAt: new Date(Date.now() + env.resetTokenTtlMs),
      },
    })
    const link = `${env.appUrl}/reset-password?token=${token}`
    if (canSendMail()) {
      // Not awaited: the time taken would tell whether the email has an account.
      sendMail(
        email,
        'Reset your SafeSpend password',
        `Open this link within 1 hour to choose a new password:\n\n${link}\n\nIf you did not ask for this, you can ignore it.`,
      ).catch((err: unknown) => console.error('[mail]', err instanceof Error ? err.message : err))
    } else {
      // Development only, see above. A link in production logs would open the account to anyone who reads them.
      console.log(`[mail] Password reset for ${email}: ${link}`)
    }
  }
}

authRouter.post('/forgot-password', limits.resetRequests, async (req, res) => {
  await requestPasswordReset(req.body)
  // Always 202 — no account enumeration
  res.status(202).json({ data: { message: 'If that email is registered, a reset link was sent' } })
})

authRouter.post('/reset-password', limits.resetAttempts, async (req, res) => {
  const { token, password } = z
    .object({ token: z.string().min(10), password: credentials.password })
    .parse(req.body)
  const row = await prisma.passwordResetToken.findUnique({ where: { tokenHash: sha256(token) } })
  if (!row || row.usedAt || row.expiresAt < new Date()) {
    throw new HttpError('UNAUTHORIZED', 'This reset link is invalid or has expired')
  }
  const passwordHash = await hashPassword(password)
  await prisma.$transaction([
    prisma.user.update({
      where: { id: row.userId },
      data: { passwordHash },
    }),
    // Every open link, not only this one
    prisma.passwordResetToken.updateMany({ where: { userId: row.userId, usedAt: null }, data: { usedAt: new Date() } }),
    // New password invalidates every existing login
    prisma.refreshToken.updateMany({
      where: { userId: row.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ])
  forgetSessions()
  res.status(204).end()
})
