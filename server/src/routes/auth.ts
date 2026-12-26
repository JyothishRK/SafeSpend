import type { Prisma } from '@prisma/client'
import { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { env } from '../env.js'
import { DEFAULT_CATEGORIES } from '../lib/defaultCategories.js'
import { HttpError, ok } from '../lib/errors.js'
import { checkLogin, hashPassword } from '../lib/password.js'
import { prisma } from '../lib/prisma.js'
import { newOpaqueToken, sha256, signAccessToken } from '../lib/tokens.js'
import * as limits from '../middleware/limits.js'

const REFRESH_COOKIE = 'refresh_token'
const COOKIE_PATH = '/api/v1/auth'
/** A just-rotated token stays usable this long, so a client that lost the
 * rotation response (iOS suspend, flaky network) can retry without a logout. */
const ROTATION_GRACE_MS = 2 * 60_000

const credentials = {
  name: z.string().trim().min(2).max(80),
  email: z.string().email().toLowerCase(),
  password: z.string().min(8).max(200),
}

export const registerSchema = z.object(credentials)
const loginSchema = z.object({ email: credentials.email, password: z.string().min(1).max(200) })

const snapshotSchema = z.object({
  expenses: z.array(
    z.object({
      id: z.string().uuid(),
      amount: z.number().int().positive(),
      title: z.string().min(1),
      note: z.string().optional(),
      categoryId: z.string().min(1),
      occurredAt: z.string().datetime(),
      paymentMethod: z.string(),
      merchant: z.string().optional(),
      location: z.string().optional(),
      isRecurring: z.boolean(),
      recurringRuleId: z.string().optional(),
      createdAt: z.string().datetime(),
      updatedAt: z.string().datetime(),
    }),
  ),
  categories: z.array(
    z.object({
      id: z.string().min(1),
      name: z.string().min(1),
      icon: z.string(),
      color: z.string(),
      isDefault: z.boolean(),
      sortOrder: z.number(),
    }),
  ),
  budgets: z.array(
    z.object({ month: z.string().regex(/^\d{4}-\d{2}$/), amount: z.number().int().positive() }),
  ),
  recurringRules: z
    .array(
      z.object({
        id: z.string().uuid(),
        amount: z.number().int().positive(),
        title: z.string().min(1),
        note: z.string().optional(),
        categoryId: z.string().min(1),
        paymentMethod: z.string(),
        merchant: z.string().optional(),
        frequency: z.enum(['daily', 'weekly', 'monthly']),
        interval: z.number().int().min(1).max(12),
        dayOfWeek: z.number().int().min(0).max(6).optional(),
        dayOfMonth: z.number().int().min(1).max(31).optional(),
        nextRunAt: z.string().datetime(),
        lastRunAt: z.string().datetime().optional(),
        active: z.boolean(),
        createdAt: z.string().datetime(),
        updatedAt: z.string().datetime(),
      }),
    )
    .default([]),
})

function publicUser(u: { id: string; name: string; email: string }) {
  return { id: u.id, name: u.name, email: u.email }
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
  familyId?: string,
) {
  const { token, hash } = newOpaqueToken()
  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash: hash,
      familyId: familyId ?? crypto.randomUUID(),
      expiresAt: new Date(Date.now() + env.refreshTokenTtlMs),
    },
  })
  if (!familyId) {
    await prisma.session.create({
      data: {
        userId: user.id,
        ip: req.ip,
        userAgent: req.headers['user-agent']?.slice(0, 255),
        deviceName: req.headers['user-agent']?.split(/[/(]/)[0]?.trim().slice(0, 60),
      },
    })
  }
  setRefreshCookie(res, token)
  return { accessToken: signAccessToken({ sub: user.id, email: user.email }), refreshToken: token }
}

/** `db` is the transaction client during guest upgrade so the account and its
 * imported rows commit together — a failed import must not leave a bare user. */
export async function createUser(input: z.infer<typeof registerSchema>, db: Prisma.TransactionClient = prisma) {
  const existing = await db.user.findUnique({ where: { email: input.email } })
  if (existing) throw new HttpError('CONFLICT', 'An account with this email already exists')
  return db.user.create({
    data: {
      name: input.name,
      email: input.email,
      passwordHash: await hashPassword(input.password),
      notificationSettings: { create: {} },
    },
  })
}

export const authRouter = Router()

authRouter.post('/register', limits.signUps, async (req, res) => {
  const input = registerSchema.parse(req.body)
  const user = await createUser(input)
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

  const categories = snapshot.categories.length
    ? snapshot.categories
    : DEFAULT_CATEGORIES.map((c) => ({ ...c }))
  const categoryIds = new Set(categories.map((c) => c.id))

  const { user, imported } = await prisma.$transaction(async (tx) => {
    const created = await createUser(input, tx)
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
  })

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
    const live = await prisma.refreshToken.count({ where: { familyId: row.familyId, revokedAt: null } })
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
  ok(res, { accessToken: signAccessToken({ sub: row.userId, email: row.user.email }), refreshToken: token })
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
    }
  }
  res.clearCookie(REFRESH_COOKIE, cookieOpts(false))
  res.status(204).end()
})

authRouter.post('/forgot-password', limits.resetRequests, async (req, res) => {
  const { email } = z.object({ email: credentials.email }).parse(req.body)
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
    // Dev mailer: log the link. Swap for a real email provider in production.
    console.log(`[mail] Password reset for ${email}: ${env.appUrl}/reset-password?token=${token}`)
  }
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
    prisma.passwordResetToken.update({ where: { id: row.id }, data: { usedAt: new Date() } }),
    // New password invalidates every existing login
    prisma.refreshToken.updateMany({
      where: { userId: row.userId, revokedAt: null },
      data: { revokedAt: new Date() },
    }),
  ])
  res.status(204).end()
})
