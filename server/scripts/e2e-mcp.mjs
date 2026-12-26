/**
 * Claude connector end-to-end: discovery → registration → sign-in → tools → refresh → revoke.
 * Run: node scripts/e2e-mcp.mjs  (server must be on PORT, default 4000, with an empty test database)
 */
import assert from 'node:assert/strict'
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const BASE = `http://localhost:${process.env.PORT ?? 4000}`
const CALLBACK = 'https://claude.ai/api/mcp/auth_callback'
const ZONE = 'Asia/Kolkata'
let passed = 0
const step = (name) => console.log(`  ✓ ${name}`, ++passed)
const json = (path, body, token) =>
  fetch(BASE + path, { method: 'POST', headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) }, body: JSON.stringify(body) })
const formPost = (url, fields) => fetch(url, { method: 'POST', redirect: 'manual', body: new URLSearchParams(fields) })

const password = 'testpass123'
async function register() {
  const email = `mcp-${randomUUID()}@test.local`
  const { data } = await (await json('/api/v1/auth/register', { name: 'Test User', email, password })).json()
  return { email, app: data.accessToken, appRefresh: data.refreshToken }
}
const me = await register()

// Discovery, the way Claude does it
const denied = await json('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' })
assert.equal(denied.status, 401)
const metadataUrl = /resource_metadata="([^"]+)"/.exec(denied.headers.get('www-authenticate'))[1]
const resource = await (await fetch(metadataUrl)).json()
assert.equal(resource.resource, `${BASE}/mcp`)
const as = await (await fetch(`${resource.authorization_servers[0]}/.well-known/oauth-authorization-server`)).json()
assert.deepEqual(as.code_challenge_methods_supported, ['S256'])
step('401 leads to the metadata')

const reg = await json(new URL(as.registration_endpoint).pathname, { redirect_uris: [CALLBACK], client_name: 'Claude' })
assert.equal(reg.status, 201)
const { client_id } = await reg.json()
for (const bad of ['https://evil.test/cb', 'https://claude.ai.evil.test/api/mcp/auth_callback', 'http://localhost.evil.test/callback', 'http://localhost:80@evil.test/callback', 'javascript:alert(1)'])
  assert.equal((await json('/oauth/register', { redirect_uris: [bad] })).status, 400, bad)
step('registers Claude and refuses other callbacks')

const pkce = () => { const verifier = randomBytes(32).toString('base64url'); return { verifier, challenge: createHash('sha256').update(verifier).digest('base64url') } }
const params = (challenge, extra = {}) => ({ response_type: 'code', client_id, redirect_uri: CALLBACK, code_challenge: challenge, code_challenge_method: 'S256', state: 's"<1>', resource: resource.resource, ...extra })
const page = await fetch(`${as.authorization_endpoint}?${new URLSearchParams(params(pkce().challenge))}`)
const html = await page.text()
assert.equal(page.status, 200)
assert.ok(html.includes('claude.ai') && !html.includes('s"<1>'), 'names the callback host and escapes input')
assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/)
const evil = await fetch(`${as.authorization_endpoint}?${new URLSearchParams(params('x', { redirect_uri: 'https://evil.test/cb' }))}`, { redirect: 'manual' })
assert.equal(evil.status, 400)
const plain = await fetch(`${as.authorization_endpoint}?${new URLSearchParams(params(pkce().challenge, { code_challenge_method: 'plain' }))}`, { redirect: 'manual' })
assert.match(plain.headers.get('location'), /error=invalid_request/)
const wrong = await formPost(as.authorization_endpoint, { ...params(pkce().challenge), action: 'allow', email: me.email, password: 'nope' })
assert.equal(wrong.status, 401)
const cancel = await formPost(as.authorization_endpoint, { ...params(pkce().challenge), action: 'deny' })
assert.match(cancel.headers.get('location'), /error=access_denied/)
step('sign-in page is safe, needs PKCE and the right password')

async function getCode(user, challenge) {
  const r = await formPost(as.authorization_endpoint, { ...params(challenge), action: 'allow', email: user.email, password })
  assert.equal(r.status, 303)
  const back = new URL(r.headers.get('location'))
  assert.equal(back.origin + back.pathname, CALLBACK)
  assert.equal(back.searchParams.get('state'), 's"<1>')
  return back.searchParams.get('code')
}
const exchange = (code, verifier, extra = {}) => formPost(as.token_endpoint, { grant_type: 'authorization_code', client_id, code, code_verifier: verifier, redirect_uri: CALLBACK, resource: resource.resource, ...extra })
async function signIn(user) {
  const { verifier, challenge } = pkce()
  const code = await getCode(user, challenge)
  const r = await exchange(code, verifier)
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('cache-control'), 'no-store')
  const again = await exchange(code, verifier)
  assert.equal((await again.json()).error, 'invalid_grant', 'a code works once')
  return r.json()
}
const mine = await signIn(me)
const stolen = await exchange(await getCode(me, pkce().challenge), pkce().verifier)
assert.equal((await stolen.json()).error, 'invalid_grant')
step('trades a code once, and only with its verifier')

assert.equal((await fetch(`${BASE}/api/v1/expenses`, { headers: { authorization: `Bearer ${mine.access_token}` } })).status, 401)
assert.equal((await json('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, me.app)).status, 401)
assert.equal((await json('/api/v1/auth/refresh', { refreshToken: mine.refresh_token })).status, 401)
assert.equal((await formPost(as.token_endpoint, { grant_type: 'refresh_token', client_id, refresh_token: me.appRefresh })).status, 400)
assert.equal((await json('/api/v1/auth/refresh', { refreshToken: `mcp:${mine.refresh_token}` })).status, 401)
step('app and connector tokens do not work in each other’s place')

async function connect(token) {
  const client = new Client({ name: 'e2e', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL(`${BASE}/mcp`), { requestInit: { headers: { authorization: `Bearer ${token}` } } }))
  return async (name, args = {}) => { if (name === 'tools') return (await client.listTools()).tools; const r = await client.callTool({ name, arguments: args }); return r.isError ? { error: r.content[0].text } : r.structuredContent }
}
const call = await connect(mine.access_token)
const tools = await call('tools')
assert.deepEqual(tools.map((t) => t.name).sort(), ['add_expense', 'delete_expense', 'get_overview', 'list_categories', 'list_expenses'])
assert.ok(tools.every((t) => t.title && t.annotations && typeof t.annotations.readOnlyHint === 'boolean'))
step('lists 5 tools, each with its marks')

const today = new Date().toLocaleDateString('en-CA', { timeZone: ZONE })
await fetch(`${BASE}/api/v1/budget`, { method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${me.app}` }, body: JSON.stringify({ month: today.slice(0, 7), amount: 3_000_000 }) })
const days = new Date(+today.slice(0, 4), +today.slice(5, 7), 0).getDate(), date = +today.slice(8)
const safe = Math.floor(3_000_000 / (days - date + 1))
const lunch = await call('add_expense', { amount: 200, title: 'Lunch', category: 'food' })
assert.equal(lunch.saved, true)
assert.equal(lunch.expense.category, 'Food')
assert.equal(lunch.expense.date, today)
assert.equal(lunch.safe_left_today, (safe - 20_000) / 100)
const inApp = await (await fetch(`${BASE}/api/v1/sync`, { headers: { authorization: `Bearer ${me.app}` } })).json()
assert.ok(inApp.data.expenses.some((e) => e.id === lunch.expense.id && e.amount === 20_000))
step('adds an expense, and the app syncs it')

const repeat = await call('add_expense', { amount: 200, title: 'Lunch', category: 'Food' })
assert.equal(repeat.saved, false)
assert.equal(repeat.expense.id, lunch.expense.id)
const second = await call('add_expense', { amount: 49.5, title: 'Chai', allow_duplicate: true })
assert.equal(second.expense.amount, 49.5)
assert.equal(second.expense.category, 'Others')
assert.match((await call('add_expense', { amount: 5, title: 'x', category: 'Nope' })).error, /Use one of: Food/)
assert.match((await call('add_expense', { amount: 5, title: 'x', date: '2100-01-01' })).error, /Future/)
assert.ok((await call('add_expense', { amount: -5, title: 'x' })).error)
const dayBefore = (n) => new Date(Date.parse(today) - n * 86_400_000).toISOString().slice(0, 10)
for (const n of [1, 2, 3]) assert.equal((await call('add_expense', { amount: 50, title: 'Auto', date: dayBefore(n) })).saved, true, 'the same thing on other days is no repeat')
const auto = await call('list_expenses', { from: dayBefore(3), to: dayBefore(1) })
assert.equal(auto.expenses.length, 3)
for (const e of auto.expenses) await call('delete_expense', { id: e.id })
assert.ok(/between 2000/.test((await call('list_expenses', { to: '9999-12-31' })).error))
const overview = await call('get_overview')
assert.equal(overview.spent_today, 249.5)
assert.equal(overview.today.length, 2)
step('takes a retry for a retry and refuses bad input')

const other = await register()
const theirs = await connect((await signIn(other)).access_token)
assert.equal((await theirs('get_overview')).today.length, 0)
assert.match((await theirs('delete_expense', { id: lunch.expense.id })).error, /not found/)
assert.equal((await call('delete_expense', { id: lunch.expense.id })).deleted, true)
assert.equal((await call('list_expenses')).expenses.length, 1)
step('keeps accounts apart, and deletes')

const refresh = (t) => formPost(as.token_endpoint, { grant_type: 'refresh_token', client_id, refresh_token: t })
const next = await (await refresh(mine.refresh_token)).json()
assert.notEqual(next.refresh_token, mine.refresh_token)
assert.equal((await refresh(mine.refresh_token)).status, 200, 'a lost answer can be retried')
assert.equal((await formPost(as.revocation_endpoint, { token: next.refresh_token })).status, 200)
assert.equal((await (await refresh(next.refresh_token)).json()).error, 'invalid_grant')
assert.equal((await (await refresh(mine.refresh_token)).json()).error, 'invalid_grant', 'signed out for good')
step('rotates refresh tokens and signs out')

const racer = await signIn(other)
const race = await Promise.all(Array.from({ length: 6 }, () => refresh(racer.refresh_token)))
assert.ok(race.every((r) => r.status === 200), 'refreshes at once all succeed')
const sessionsUrl = `${BASE}/api/v1/me/sessions`, asOther = { authorization: `Bearer ${other.app}` }
for (const s of (await (await fetch(sessionsUrl, { headers: asOther })).json()).data.sessions) await fetch(`${sessionsUrl}/${s.id}`, { method: 'DELETE', headers: asOther })
assert.equal((await refresh((await race[0].json()).refresh_token)).status, 400)
step('survives refreshes at once, and removing the session signs Claude out')

const victim = await register()
const guess = (path) => formPost(BASE + path, { ...params(pkce().challenge), action: 'allow', email: victim.email, password: 'guess' })
for (let i = 0; i < 7; i++) assert.equal((await formPost(as.authorization_endpoint, { ...params(pkce().challenge), action: 'deny', email: '' })).status, 303)
for (let i = 0; i < 5; i++) assert.equal((await guess('/oauth/authorize')).status, 401)
assert.equal((await guess('/OAuth/Authorize/')).status, 429)
assert.equal((await fetch(as.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })).status, 400)
step('limits password guesses in any spelling, and answers bad JSON with 400')
console.log(`\n${passed} steps passed`)
