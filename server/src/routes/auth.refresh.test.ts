import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { sha256 } from '../lib/tokens.js'

type Row = {
  id: string
  userId: string
  tokenHash: string
  familyId: string
  expiresAt: Date
  revokedAt: Date | null
  replacedBy: string | null
}

const db = vi.hoisted(() => {
  process.env.JWT_SECRET ??= 'test-secret'
  return { rows: [] as Row[] }
})

vi.mock('../lib/prisma.js', () => {
  const match = (r: Row, w: Partial<Row>) =>
    Object.entries(w).every(([k, v]) => (r as Record<string, unknown>)[k] === v)
  const refreshToken = {
    findUnique: async ({ where }: { where: Partial<Row> }) => {
      const r = db.rows.find((x) => match(x, where))
      return r ? { ...r, user: { email: 'a@b.com' } } : null
    },
    create: async ({ data }: { data: Partial<Row> }) => {
      const r = { id: `id${db.rows.length}`, revokedAt: null, replacedBy: null, ...data } as Row
      db.rows.push(r)
      return r
    },
    update: async ({ where, data }: { where: Partial<Row>; data: Partial<Row> }) =>
      Object.assign(db.rows.find((x) => match(x, where))!, data),
    updateMany: async ({ where, data }: { where: Partial<Row>; data: Partial<Row> }) => {
      const hit = db.rows.filter((x) => match(x, where))
      hit.forEach((r) => Object.assign(r, data))
      return { count: hit.length }
    },
    count: async ({ where }: { where: Partial<Row> }) => db.rows.filter((x) => match(x, where)).length,
  }
  const prisma = { refreshToken, $queryRaw: async () => [], $transaction: (work: (tx: unknown) => unknown) => work(prisma) }
  return { prisma }
})

const { createApp } = await import('../app.js')

let server: ReturnType<ReturnType<typeof createApp>['listen']>
let base: string

beforeAll(async () => {
  server = createApp().listen(0)
  await new Promise((r) => server.once('listening', r))
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/auth`
})
afterAll(() => server.close())
beforeEach(() => {
  db.rows.length = 0
})

function seed(token: string, over: Partial<Row> = {}) {
  db.rows.push({
    id: `s-${token}`,
    userId: 'u1',
    tokenHash: sha256(token),
    familyId: 'f1',
    expiresAt: new Date(Date.now() + 1e9),
    revokedAt: null,
    replacedBy: null,
    ...over,
  })
}

const post = (path: string, init: { body?: unknown; cookie?: string } = {}) =>
  fetch(`${base}${path}`, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(init.cookie ? { cookie: `refresh_token=${init.cookie}` } : {}),
    },
    body: JSON.stringify(init.body ?? {}),
  })

const familyRevoked = () => db.rows.filter((r) => r.familyId === 'f1').every((r) => r.revokedAt)

describe('POST /auth/refresh', () => {
  it('accepts a body token without a cookie and returns both tokens + cookie', async () => {
    seed('t1')
    const res = await post('/refresh', { body: { refreshToken: 't1' } })
    expect(res.status).toBe(200)
    const { data } = (await res.json()) as { data: { accessToken: string; refreshToken: string } }
    expect(data.accessToken).toBeTruthy()
    expect(data.refreshToken).toBeTruthy()
    expect(res.headers.get('set-cookie')).toContain('refresh_token=')
  })

  it('accepts a cookie token', async () => {
    seed('t1')
    expect((await post('/refresh', { cookie: 't1' })).status).toBe(200)
  })

  it('prefers the body token over a stale cookie', async () => {
    seed('old', { revokedAt: new Date(Date.now() - 180_000), replacedBy: 'x' })
    seed('live')
    const res = await post('/refresh', { cookie: 'old', body: { refreshToken: 'live' } })
    expect(res.status).toBe(200)
    expect(familyRevoked()).toBe(false)
  })

  it('401s with no token', async () => {
    expect((await post('/refresh')).status).toBe(401)
  })

  it('allows a token rotated 30s ago and keeps the family alive', async () => {
    seed('old', { revokedAt: new Date(Date.now() - 30_000), replacedBy: 'x' })
    seed('live')
    const res = await post('/refresh', { body: { refreshToken: 'old' } })
    expect(res.status).toBe(200)
    expect(db.rows.some((r) => !r.revokedAt)).toBe(true)
    expect(db.rows.find((r) => r.tokenHash === sha256('live'))!.revokedAt).toBeNull()
  })

  it('rejects a token rotated 3min ago and revokes the family', async () => {
    seed('old', { revokedAt: new Date(Date.now() - 180_000), replacedBy: 'x' })
    seed('live')
    expect((await post('/refresh', { body: { refreshToken: 'old' } })).status).toBe(401)
    expect(familyRevoked()).toBe(true)
  })

  it('rejects a grace-window token once the family is fully revoked', async () => {
    seed('old', { revokedAt: new Date(Date.now() - 30_000), replacedBy: 'x' })
    seed('dead', { revokedAt: new Date(Date.now() - 10_000) })
    expect((await post('/refresh', { body: { refreshToken: 'old' } })).status).toBe(401)
  })
})

describe('POST /auth/logout', () => {
  it('revokes the family using a body token', async () => {
    seed('t1')
    seed('t2')
    const res = await post('/logout', { body: { refreshToken: 't1' } })
    expect(res.status).toBe(204)
    expect(familyRevoked()).toBe(true)
  })
})
