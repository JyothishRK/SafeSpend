import { Router } from 'express'
import { z } from 'zod'
import { env } from '../env.js'
import { isCurrency } from '../lib/currencies.js'
import { HttpError, ok } from '../lib/errors.js'
import { hashPassword, verifyPassword } from '../lib/password.js'
import { prisma } from '../lib/prisma.js'
import { sendPush } from '../lib/push.js'
import { pushSubscriptionSchema } from '../lib/pushSubscription.js'
import { endSession } from '../lib/refresh.js'
import { forgetSessions } from '../lib/sessions.js'
import { isTimeZone } from '../lib/zonedTime.js'
import { requireAuth } from '../middleware/auth.js'
import * as limits from '../middleware/limits.js'

export const meRouter = Router()
meRouter.use(requireAuth)

meRouter.get('/', async (req, res) => {
  const user = await prisma.user.findUnique({
    where: { id: req.userId },
    include: { notificationSettings: true },
  })
  if (!user) throw new HttpError('NOT_FOUND', 'User not found')
  const { passwordHash: _ph, notificationSettings, ...rest } = user
  ok(res, { user: rest, notificationSettings })
})

meRouter.patch('/', async (req, res) => {
  const input = z
    .object({
      name: z.string().trim().min(2).max(80).optional(),
      avatarUrl: z.string().url().max(500).nullish(),
      currency: z.string().refine(isCurrency, 'Unknown currency').optional(),
      timeZone: z.string().max(64).refine(isTimeZone).optional().catch(undefined),
      theme: z.enum(['system', 'light', 'dark']).optional(),
    })
    .parse(req.body)
  const user = await prisma.user.update({ where: { id: req.userId }, data: input })
  const { passwordHash: _ph, ...rest } = user
  ok(res, { user: rest })
})

meRouter.patch('/password', limits.passwordChecks, async (req, res) => {
  const input = z
    .object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(8).max(200) })
    .parse(req.body)
  const user = await prisma.user.findUnique({ where: { id: req.userId } })
  if (!user || !(await verifyPassword(input.currentPassword, user.passwordHash))) {
    // Not 401, which clients take for an expired sign-in.
    throw new HttpError('FORBIDDEN', 'Current password is incorrect')
  }
  const passwordHash = await hashPassword(input.newPassword)
  await prisma.$transaction(async (tx) => {
    // Not over a password that was set meanwhile, such as with a reset link.
    const { count } = await tx.user.updateMany({ where: { id: user.id, passwordHash: user.passwordHash }, data: { passwordHash } })
    if (count === 0) throw new HttpError('FORBIDDEN', 'Current password is incorrect')
    await tx.refreshToken.updateMany({
      // Every other sign-in ends. The one that made the change goes on.
      where: { userId: user.id, revokedAt: null, ...(req.sessionId && { familyId: { not: req.sessionId } }) },
      data: { revokedAt: new Date() },
    })
  })
  forgetSessions()
  res.status(204).end()
})

meRouter.get('/sessions', async (req, res) => {
  // A session counts while its token family has a token that still works. The newest one says when it was last used.
  const live = await prisma.refreshToken.findMany({
    where: { userId: req.userId, revokedAt: null, expiresAt: { gt: new Date() } },
    select: { familyId: true, createdAt: true },
    orderBy: { createdAt: 'asc' },
  })
  const lastUsed = new Map(live.map((t) => [t.familyId, t.createdAt]))
  const rows = await prisma.session.findMany({ where: { userId: req.userId, id: { in: [...lastUsed.keys()] } } })
  const byId = new Map(rows.map((s) => [s.id, s]))
  // Sign-ins from before sessions shared the family's id have no matching row, but must be listed too.
  const sessions = [...lastUsed]
    .map(([id, lastSeenAt]) => ({
      id,
      deviceName: byId.get(id)?.deviceName ?? null,
      userAgent: byId.get(id)?.userAgent ?? null,
      lastSeenAt,
      current: id === req.sessionId,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current) || b.lastSeenAt.getTime() - a.lastSeenAt.getTime())
  ok(res, { sessions })
})

meRouter.delete('/sessions/:id', async (req, res) => {
  await prisma.session.updateMany({
    where: { id: req.params.id, userId: req.userId },
    data: { revokedAt: new Date() },
  })
  // A session shares its id with its token family, so removing it signs that device or Claude out.
  await endSession({ userId: req.userId, familyId: req.params.id })
  res.status(204).end()
})

meRouter.put('/notifications', async (req, res) => {
  const input = z
    .object({
      enabled: z.boolean(),
      dailyReminder: z.boolean(),
      morningDigest: z.boolean(),
      threshold80: z.boolean(),
      threshold90: z.boolean(),
      threshold100: z.boolean(),
      /** null removes it. */
      pushSubscription: pushSubscriptionSchema.nullish(),
    })
    .parse(req.body)
  const data = {
    ...input,
    pushSubscription: input.pushSubscription ? JSON.stringify(input.pushSubscription) : input.pushSubscription,
  }
  const settings = await prisma.notificationSettings.upsert({
    where: { userId: req.userId },
    create: { ...data, userId: req.userId, pushSubscription: data.pushSubscription ?? null },
    update: data,
  })
  ok(res, { notificationSettings: settings })
})

/** VAPID public key for Web Push subscription. */
meRouter.get('/notifications/vapid-public-key', (_req, res) => {
  if (!env.vapidPublicKey) {
    res.status(503).json({ error: { code: 'NOT_CONFIGURED', message: 'Push notifications are not configured' } })
    return
  }
  ok(res, { publicKey: env.vapidPublicKey })
})

/** Send a one-off push to the caller's own saved subscription — for verifying setup. */
meRouter.post('/notifications/test', limits.pushTests, async (req, res) => {
  const settings = await prisma.notificationSettings.findUnique({ where: { userId: req.userId } })
  if (!settings?.pushSubscription) {
    throw new HttpError('NOT_FOUND', 'No push subscription saved for this account')
  }
  const sent = await sendPush(settings.pushSubscription, {
    title: 'SafeSpend',
    body: 'Test notification — push is working!',
  })
  if (!sent) throw new HttpError('INTERNAL', 'Push delivery failed — check server logs')
  res.status(204).end()
})

meRouter.delete('/', limits.passwordChecks, async (req, res) => {
  const { password } = z.object({ password: z.string().min(1, 'Enter your password').max(200) }).parse(req.body ?? {})
  const user = await prisma.user.findUnique({ where: { id: req.userId } })
  if (!user || !(await verifyPassword(password, user.passwordHash))) {
    throw new HttpError('FORBIDDEN', 'Password is incorrect')
  }
  await prisma.user.delete({ where: { id: req.userId } }) // cascades everything
  forgetSessions()
  res.status(204).end()
})
