/**
 * What an attacker or an unlucky user would try. Run: node scripts/e2e-security.mjs
 * (server on PORT, default 4000, with a test database; run it last, as it uses up some limits)
 */
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'

const BASE = `http://localhost:${process.env.PORT ?? 4000}/api/v1`
let passed = 0
const step = (name) => console.log(`  ✓ ${name}`, ++passed)
const call = async (method, path, body, token) => {
  const res = await fetch(BASE + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  })
  const text = await res.text()
  return { status: res.status, headers: res.headers, text, data: text.startsWith('{') ? JSON.parse(text).data : undefined }
}
const password = 'testpass123'
const email = `sec-${randomUUID()}@test.local`
const a = (await call('POST', '/auth/register', { name: 'Test User', email, password })).data
const login = async (pw = password) => (await call('POST', '/auth/login', { email, password: pw })).data

// A guest's long note is cut, not a reason to refuse the account
const now = new Date().toISOString()
const long = { id: crypto.randomUUID(), amount: 500, title: 't'.repeat(300), note: 'n'.repeat(900), categoryId: 'cat-food', occurredAt: now, paymentMethod: 'upi', isRecurring: false, createdAt: now, updatedAt: now }
const guest = await call('POST', '/auth/guest/upgrade', { name: 'Guest User', email: `g${Date.now()}@test.local`, password, snapshot: { expenses: [long], categories: [], budgets: [] } })
assert.equal(guest.status, 201)

// A small request must not turn into a huge amount of work or a huge answer
const zeros = `[${'0,'.repeat(900_000)}0]`
for (const [path, body, token] of [
  ['/auth/guest/upgrade', `{"name":"xx","email":"q@q.co","password":"12345678","snapshot":{"expenses":${zeros},"categories":[],"budgets":[]}}`],
  ['/expenses/batch', `{"operations":${zeros}}`, a.accessToken],
]) {
  const started = Date.now()
  const r = await call('POST', path, body, token)
  assert.equal(r.status, 400, path)
  assert.ok(r.text.length < 5_000 && Date.now() - started < 3_000, `${path}: ${r.text.length} bytes`)
}
assert.equal((await call('POST', '/auth/login', `{"email":"${'a'.repeat(200_000)}"}`)).status, 413)
step('refuses oversized requests cheaply')

for (const bad of [{ icon: 'x'.repeat(41) }, { id: 'x'.repeat(65) }]) assert.equal((await call('POST', '/categories', { name: 'Big', icon: 'gift', color: 'red', ...bad }, a.accessToken)).status, 400)
const expense = { id: randomUUID(), title: 'x', categoryId: 'cat-food', occurredAt: new Date(Date.now() - 1000).toISOString(), paymentMethod: 'upi' }
assert.equal((await call('POST', '/expenses', { ...expense, amount: 1_000_000_000_001 }, a.accessToken)).status, 400)
assert.equal((await call('GET', '/expenses?minAmount=1e20', undefined, a.accessToken)).status, 400)
assert.equal((await call('POST', '/categories', { name: 'Gifts', icon: 'gift', color: 'red' }, a.accessToken)).status, 201)
step('limits the size of what is stored')

const prefs = { enabled: true, dailyReminder: true, morningDigest: true, threshold80: true, threshold90: true, threshold100: true }
const keys = { p256dh: 'x', auth: 'y' }
for (const endpoint of ['https://10.0.0.1/', 'http://fcm.googleapis.com/x', 'https://fcm.googleapis.com.evil.test/', 'https://fcm.googleapis.com:8443/x', 'https://evil.test/#fcm.googleapis.com', 'https://a@fcm.googleapis.com/x'])
  assert.equal((await call('PUT', '/me/notifications', { ...prefs, pushSubscription: { endpoint, keys } }, a.accessToken)).status, 400, endpoint)
assert.equal((await call('PUT', '/me/notifications', { ...prefs, pushSubscription: { endpoint: 'https://fcm.googleapis.com/fcm/send/abc', keys } }, a.accessToken)).status, 200)
const cleared = await call('PUT', '/me/notifications', { ...prefs, pushSubscription: null }, a.accessToken)
assert.equal(cleared.data.notificationSettings.pushSubscription, null)
step('sends push only to browser push services')

const b = await login()
const c = await login()
assert.equal((await call('GET', '/me', undefined, b.accessToken)).status, 200)
await call('POST', '/auth/logout', { refreshToken: b.refreshToken })
assert.equal((await call('GET', '/me', undefined, b.accessToken)).status, 401, 'logout ends the access token')
const { sessions } = (await call('GET', '/me/sessions', undefined, a.accessToken)).data
const cId = JSON.parse(Buffer.from(c.accessToken.split('.')[1], 'base64url')).sid
assert.ok(sessions.some((s) => s.id === cId && !s.current))
assert.equal(sessions.filter((s) => s.current).length, 1)
await call('DELETE', `/me/sessions/${cId}`, undefined, a.accessToken)
assert.equal((await call('GET', '/me', undefined, c.accessToken)).status, 401)
assert.equal((await call('POST', '/auth/refresh', { refreshToken: c.refreshToken })).status, 401)
const d = await login()
assert.equal((await call('PATCH', '/me/password', { currentPassword: 'wrong-pass', newPassword: 'another-pass-1' }, a.accessToken)).status, 403)
assert.equal((await call('PATCH', '/me/password', { currentPassword: password, newPassword: 'another-pass-1' }, a.accessToken)).status, 204)
assert.equal((await call('GET', '/me/sessions', undefined, a.accessToken)).data.sessions.length, 1)
assert.equal((await call('GET', '/me', undefined, d.accessToken)).status, 401, 'other sign-ins end')
const own = await call('GET', '/me', undefined, a.accessToken)
assert.equal(own.status, 200, 'the one that changed it goes on')
assert.equal(own.headers.get('cache-control'), 'no-store')
step('ends sign-ins at once on logout, removal and password change')

assert.equal((await call('DELETE', '/me', {}, a.accessToken)).status, 400)
assert.equal((await call('DELETE', '/me', { password }, a.accessToken)).status, 403)
assert.equal((await call('DELETE', '/me', { password: 'another-pass-1' }, a.accessToken)).status, 204)
assert.equal((await call('GET', '/me', undefined, a.accessToken)).status, 401)
step('deletes an account only with its password')
console.log(`\n${passed} steps passed`)
