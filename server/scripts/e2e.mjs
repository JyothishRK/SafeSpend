/**
 * API end-to-end smoke test — exercises auth, CRUD, sync, insights, export.
 * Run: node scripts/e2e.mjs  (server must be on PORT, default 4000)
 */
import { randomUUID } from 'node:crypto'

const BASE = `http://localhost:${process.env.PORT ?? 4000}/api/v1`
const email = `e2e-${Date.now()}@test.local`
const password = 'testpass123'
let cookies = ''
let accessToken = ''
let categoryId = ''
let expenseId = randomUUID()
let fail = 0
let pass = 0

function assert(cond, msg) {
  if (cond) {
    pass++
    console.log(`  ✓ ${msg}`)
  } else {
    fail++
    console.error(`  ✗ ${msg}`)
  }
}

async function req(method, path, body, auth = true) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      ...(cookies ? { Cookie: cookies } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  })
  const setCookie = res.headers.getSetCookie?.() ?? []
  for (const c of setCookie) {
    const part = c.split(';')[0]
    if (part.startsWith('refresh_token=')) cookies = part
  }
  const text = await res.text()
  let json
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = text
  }
  return { status: res.status, json, text }
}

async function run() {
  console.log('\n=== SafeSpend API E2E ===\n')

  // Health
  const health = await fetch(`http://localhost:${process.env.PORT ?? 4000}/health`)
  assert(health.ok, 'GET /health')

  // Register
  const reg = await req('POST', '/auth/register', { name: 'E2E User', email, password }, false)
  assert(reg.status === 201, `POST /auth/register → ${reg.status}`)
  accessToken = reg.json?.data?.accessToken ?? ''
  assert(Boolean(accessToken), 'access token received')
  assert(Boolean(cookies), 'refresh cookie set')

  // Me
  const me = await req('GET', '/me')
  assert(me.status === 200 && me.json?.data?.user?.email === email, 'GET /me')

  // Categories (seeded defaults)
  const cats = await req('GET', '/categories')
  assert(cats.status === 200 && cats.json?.data?.categories?.length >= 10, 'GET /categories (defaults seeded)')
  categoryId = cats.json?.data?.categories?.[0]?.id ?? ''
  assert(Boolean(categoryId), 'category id resolved')

  // Budget
  const budgetPut = await req('PUT', '/budget', { month: '2026-07', amount: 500_000 })
  assert(budgetPut.status === 200, 'PUT /budget')
  const budgetGet = await req('GET', '/budget?month=2026-07')
  assert(budgetGet.json?.data?.budget?.amount === 500_000, 'GET /budget')

  // Expense create (idempotent)
  const occurredAt = '2026-07-07T10:00:00.000Z'
  const expBody = {
    id: expenseId,
    amount: 12_500,
    title: 'E2E Lunch',
    categoryId,
    occurredAt,
    paymentMethod: 'upi',
    isRecurring: false,
  }
  const expPost = await req('POST', '/expenses', expBody)
  assert(expPost.status === 201, `POST /expenses → ${expPost.status}`)
  const expReplay = await req('POST', '/expenses', expBody)
  assert(expReplay.status === 200, 'POST /expenses idempotent replay → 200')

  const expGet = await req('GET', `/expenses/${expenseId}`)
  assert(expGet.status === 200 && expGet.json?.data?.expense?.title === 'E2E Lunch', 'GET /expenses/:id')

  const expList = await req('GET', '/expenses?limit=10')
  assert(expList.status === 200 && expList.json?.data?.expenses?.length >= 1, 'GET /expenses list')

  // Batch sync (outbox replay)
  const catId2 = `cat-e2e-${Date.now()}`
  const batch = await req('POST', '/expenses/batch', {
    operations: [
      {
        opId: randomUUID(),
        entity: 'category',
        op: 'create',
        payload: { id: catId2, name: 'E2E Cat', icon: 'star', color: 'blue' },
        ts: new Date().toISOString(),
      },
      {
        opId: randomUUID(),
        entity: 'budget',
        op: 'update',
        payload: { month: '2026-08', amount: 600_000 },
        ts: new Date().toISOString(),
      },
    ],
  })
  assert(batch.status === 200 && batch.json?.data?.results?.every((r) => r.ok), 'POST /expenses/batch')

  // Batch sync — recurring rules travel through the same outbox as expenses
  const ruleId = randomUUID()
  const rulePayload = {
    id: ruleId,
    amount: 45_000,
    title: 'Batch Rent',
    categoryId,
    paymentMethod: 'netbanking',
    frequency: 'monthly',
    interval: 1,
    dayOfMonth: 5,
    nextRunAt: '2026-08-05T00:00:00.000Z',
    active: true,
    updatedAt: '2026-07-07T10:00:00.000Z',
  }
  const ruleBatch = await req('POST', '/expenses/batch', {
    operations: [
      {
        opId: randomUUID(),
        entity: 'recurringRule',
        op: 'create',
        payload: rulePayload,
        ts: new Date().toISOString(),
      },
    ],
  })
  assert(
    ruleBatch.status === 200 && ruleBatch.json?.data?.results?.[0]?.ok,
    'POST /expenses/batch (recurringRule create)',
  )

  // A stale update loses to the stored row (LWW on updatedAt)
  const staleBatch = await req('POST', '/expenses/batch', {
    operations: [
      {
        opId: randomUUID(),
        entity: 'recurringRule',
        op: 'update',
        payload: { ...rulePayload, title: 'Stale Rent', updatedAt: '2026-07-01T00:00:00.000Z' },
        ts: new Date().toISOString(),
      },
    ],
  })
  const afterStale = await req('GET', '/recurring')
  assert(
    staleBatch.json?.data?.results?.[0]?.ok &&
      afterStale.json?.data?.rules?.find((r) => r.id === ruleId)?.title === 'Batch Rent',
    'batch recurringRule update is last-write-wins on updatedAt',
  )

  // A poison op reports its own failure without blocking the rest of the batch
  const poisonBatch = await req('POST', '/expenses/batch', {
    operations: [
      {
        opId: 'poison-op',
        entity: 'recurringRule',
        op: 'create',
        payload: { ...rulePayload, id: randomUUID(), categoryId: 'does-not-exist' },
        ts: new Date().toISOString(),
      },
    ],
  })
  assert(
    poisonBatch.json?.data?.results?.[0]?.ok === false &&
      /Category not found/.test(poisonBatch.json?.data?.results?.[0]?.error ?? ''),
    'batch reports per-op validation error (client parks it)',
  )

  // Delta sync
  const sync1 = await req('GET', '/sync')
  assert(sync1.status === 200 && sync1.json?.data?.serverTime, 'GET /sync (full pull)')
  const since = sync1.json.data.serverTime
  const sync2 = await req('GET', `/sync?since=${encodeURIComponent(since)}`)
  assert(sync2.status === 200, 'GET /sync?since= (delta)')

  // Dashboard & analytics
  const dash = await req('GET', '/dashboard?date=2026-07-07')
  assert(dash.status === 200 && dash.json?.data?.dailySafeSpend !== undefined, 'GET /dashboard')
  const analytics = await req('GET', '/analytics?from=2026-07-01&to=2026-07-31')
  assert(
    analytics.status === 200 && Array.isArray(analytics.json?.data?.weeklyTotals),
    'GET /analytics (weeklyTotals)',
  )

  // Export CSV
  const expRes = await fetch(`${BASE}/export?format=csv`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  const csv = await expRes.text()
  assert(expRes.ok && csv.includes('E2E Lunch'), 'GET /export?format=csv')

  // Export xlsx
  const xlsxRes = await fetch(`${BASE}/export?format=xlsx`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  })
  assert(xlsxRes.ok && xlsxRes.headers.get('content-type')?.includes('spreadsheet'), 'GET /export?format=xlsx')

  // Recurring rules
  const recurBody = {
    amount: 9999,
    title: 'Netflix',
    categoryId,
    paymentMethod: 'card',
    frequency: 'monthly',
    interval: 1,
  }
  const recurPost = await req('POST', '/recurring', recurBody)
  assert(recurPost.status === 201 && recurPost.json?.data?.rule?.id, 'POST /recurring')
  const recurList = await req('GET', '/recurring')
  assert(recurList.status === 200 && recurList.json?.data?.rules?.length >= 1, 'GET /recurring')

  // Client-supplied id makes the create idempotent
  const clientRuleId = randomUUID()
  const recurWithId = await req('POST', '/recurring', { ...recurBody, id: clientRuleId })
  assert(
    recurWithId.status === 201 && recurWithId.json?.data?.rule?.id === clientRuleId,
    'POST /recurring honours a client id',
  )
  const recurReplay = await req('POST', '/recurring', { ...recurBody, id: clientRuleId })
  assert(recurReplay.status === 200, 'POST /recurring idempotent replay → 200')

  // Refresh token rotation
  const oldCookie = cookies
  const refresh = await req('POST', '/auth/refresh', null, false)
  assert(refresh.status === 200 && refresh.json?.data?.accessToken, 'POST /auth/refresh')
  accessToken = refresh.json.data.accessToken
  assert(cookies !== oldCookie, 'refresh cookie rotated')

  // Guest upgrade
  const guestEmail = `guest-${Date.now()}@test.local`
  const guestCat = 'cat-food'
  const guestExpId = randomUUID()
  const upgrade = await req(
    'POST',
    '/auth/guest/upgrade',
    {
      name: 'Guest Upgraded',
      email: guestEmail,
      password,
      snapshot: {
        expenses: [
          {
            id: guestExpId,
            amount: 5000,
            title: 'Guest Coffee',
            categoryId: guestCat,
            occurredAt: '2026-07-06T08:00:00.000Z',
            paymentMethod: 'cash',
            isRecurring: false,
            createdAt: '2026-07-06T08:00:00.000Z',
            updatedAt: '2026-07-06T08:00:00.000Z',
          },
        ],
        categories: [
          { id: guestCat, name: 'Food', icon: 'utensils', color: 'orange', isDefault: true, sortOrder: 0 },
        ],
        budgets: [{ month: '2026-07', amount: 300_000 }],
        recurringRules: [
          {
            id: randomUUID(),
            amount: 120_000,
            title: 'Guest Rent',
            categoryId: guestCat,
            paymentMethod: 'netbanking',
            frequency: 'monthly',
            interval: 1,
            dayOfMonth: 1,
            nextRunAt: '2026-08-01T00:00:00.000Z',
            active: true,
            createdAt: '2026-07-06T08:00:00.000Z',
            updatedAt: '2026-07-06T08:00:00.000Z',
          },
          {
            // Orphan category → dropped, exactly like expenses
            id: randomUUID(),
            amount: 500,
            title: 'Orphan Rule',
            categoryId: 'cat-missing',
            paymentMethod: 'cash',
            frequency: 'daily',
            interval: 1,
            nextRunAt: '2026-08-01T00:00:00.000Z',
            active: true,
            createdAt: '2026-07-06T08:00:00.000Z',
            updatedAt: '2026-07-06T08:00:00.000Z',
          },
        ],
      },
    },
    false,
  )
  assert(upgrade.status === 201 && upgrade.json?.data?.imported?.expenses === 1, 'POST /auth/guest/upgrade')
  assert(
    upgrade.json?.data?.imported?.recurringRules === 1,
    'guest upgrade imports recurring rules and drops orphaned ones',
  )

  // Logout
  const logout = await req('POST', '/auth/logout', null, false)
  assert(logout.status === 204, 'POST /auth/logout')

  console.log(`\n=== Results: ${pass} passed, ${fail} failed ===\n`)
  process.exit(fail > 0 ? 1 : 0)
}

run().catch((err) => {
  console.error(err)
  process.exit(1)
})
