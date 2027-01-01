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
async function register(extra = {}) {
  const email = `mcp-${randomUUID()}@test.local`
  const { data } = await (await json('/api/v1/auth/register', { name: 'Test User', email, password, ...extra })).json()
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
for (const [path, type] of [['/favicon.ico', 'image/x-icon'], ['/favicon.svg', 'image/svg+xml'], ['/icon.png', 'image/png']]) {
  const icon = await fetch(BASE + path)
  assert.ok(icon.status === 200 && icon.headers.get('content-type').startsWith(type) && icon.headers.get('cross-origin-resource-policy') === 'cross-origin', path)
}
step('sign-in page is safe, needs PKCE and the right password')

// Documentation, policies and the reset form are at the connector's own address, and lead nowhere else
for (const path of ['/connect.html', '/support.html', '/privacy.html', '/terms.html', '/forgot-password']) {
  const r = await fetch(BASE + path)
  const text = await r.text()
  assert.ok(r.status === 200 && r.headers.get('content-type').startsWith('text/html'), path)
  assert.doesNotMatch(text, /\{\{|undefined|localhost:5173/, path)
}
assert.ok((await (await fetch(`${BASE}/connect.html`)).text()).includes(`${BASE}/mcp`))
assert.match((await fetch(`${BASE}/pages.css`)).headers.get('content-type'), /text\/css/)
for (const [, href] of html.matchAll(/href="([^"]+)"/g)) assert.ok(href.startsWith('/'), href)
const reset = (email) => formPost(`${BASE}/forgot-password`, { email })
const [known, unknown] = [await (await reset(me.email)).text(), await (await reset(`nobody-${randomUUID()}@test.local`)).text()]
assert.ok(known === unknown && known.includes('Check your email') && known.includes('spam folder'), 'does not tell who has an account, and says where to look')
assert.equal((await reset('not an email')).status, 400)
step('serves its pages and the reset form from the same address')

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
const beforeChange = pkce()
const oldCode = await getCode(me, beforeChange.challenge)
const changePassword = (currentPassword, newPassword) => fetch(`${BASE}/api/v1/me/password`, { method: 'PATCH', headers: { 'content-type': 'application/json', authorization: `Bearer ${me.app}` }, body: JSON.stringify({ currentPassword, newPassword }) })
assert.equal((await changePassword(password, 'another-pass-1')).status, 204)
assert.equal((await (await exchange(oldCode, beforeChange.verifier)).json()).error, 'invalid_grant', 'a code ends with the password it was given for')
assert.equal((await changePassword('another-pass-1', password)).status, 204)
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
  return async (name, args = {}) => { if (name === 'tools') return (await client.listTools()).tools; if (name === 'prompts') return (await client.listPrompts()).prompts; const r = await client.callTool({ name, arguments: args }); return r.isError ? { error: r.content[0].text } : r.structuredContent }
}
const call = await connect(mine.access_token)
const tools = await call('tools')
assert.deepEqual(tools.map((t) => t.name).sort(), ['add_expense', 'add_recurring_expense', 'create_category', 'delete_category', 'delete_expense', 'get_overview', 'get_spending_summary', 'list_categories', 'list_expenses', 'list_recurring_expenses', 'set_budget', 'stop_recurring_expense', 'update_expense', 'update_settings'])
for (const t of tools) {
  assert.ok(t.title && t.name.length <= 64 && t.description, t.name)
  const h = t.annotations
  assert.equal(h.readOnlyHint, /^(get|list)_/.test(t.name), t.name)
  assert.equal(h.destructiveHint, /^(set|update|delete|stop)_/.test(t.name), t.name)
}
assert.deepEqual((await call('prompts')).map((p) => p.name).sort(), ['daily_check_in', 'monthly_review', 'set_up'])
step('lists 13 tools and 3 prompts, each with its marks')

const dayBeforeOf = (d) => new Date(Date.parse(d) - 86_400_000).toISOString().slice(0, 10)
const today = new Date().toLocaleDateString('en-CA', { timeZone: ZONE })
const fresh = await call('get_overview')
assert.equal(fresh.budget, null)
assert.match(fresh.next_step, /set_budget/)
// An earlier month's budget holds until a new one is set
const lastMonth = dayBeforeOf(`${today.slice(0, 7)}-01`).slice(0, 7)
await call('set_budget', { amount: 10_000, month: lastMonth })
assert.equal((await call('get_overview')).budget, 10_000)
const viaApi = await (await fetch(`${BASE}/api/v1/budget?month=${today.slice(0, 7)}`, { headers: { authorization: `Bearer ${me.app}` } })).json()
assert.equal(viaApi.data.budget.amount, 1_000_000)
const budget = await call('set_budget', { amount: 30_000 })
assert.equal(budget.budget, 30_000)
step('guides a new account to a budget, and carries it into a new month')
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
const edited = await call('update_expense', { id: second.expense.id, title: 'Masala chai', category: 'Food', note: 'with Asha' })
assert.equal(edited.before.title, 'Chai')
assert.deepEqual([edited.expense.title, edited.expense.category, edited.expense.amount, edited.expense.note], ['Masala chai', 'Food', 49.5, 'with Asha'])
assert.equal((await call('update_expense', { id: second.expense.id, note: '' })).expense.note, undefined)
assert.match((await call('update_expense', { id: second.expense.id })).error, /Nothing to change/)
assert.equal((await call('list_expenses', { search: 'masala' })).expenses.length, 1)
const [part, whole] = [await call('list_expenses', { limit: 1 }), await call('list_expenses')]
assert.ok(part.has_more && part.expenses.length === 1 && part.total === whole.total && part.count === whole.expenses.length)
assert.equal((await call('list_expenses', { category: 'Bills' })).expenses.length, 0)
const summary = await call('get_spending_summary')
assert.equal(summary.total, 249.5)
assert.deepEqual(summary.by_category.map((c) => [c.category, c.total, c.share_percent]), [['Food', 249.5, 100]])
assert.equal(summary.largest[0].title, 'Lunch')
step('edits, searches and sums up')

assert.ok((await call('create_category', { name: 'Coffee', icon: 'coffee' })).categories.includes('Coffee'))
assert.match((await call('create_category', { name: 'coffee' })).error, /already/)
const cappuccino = await call('add_expense', { amount: 30, title: 'Cappuccino', category: 'Coffee' })
assert.equal(cappuccino.expense.category, 'Coffee')
assert.match((await call('delete_category', { name: 'Others' })).error, /cannot be deleted/)
assert.match((await call('delete_category', { name: 'Nope' })).error, /No such category/)
const coffeeGone = await call('delete_category', { name: 'Coffee' })
assert.deepEqual([coffeeGone.deleted, coffeeGone.name], [true, 'Coffee'])
assert.ok(!coffeeGone.categories.includes('Coffee'))
const cappuccinoAfter = await call('list_expenses', { search: 'Cappuccino' })
assert.equal(cappuccinoAfter.expenses[0].category, 'Others')
assert.ok((await call('create_category', { name: 'Tea', icon: 'coffee' })).categories.includes('Tea'))
const gingerTea = await call('add_expense', { amount: 20, title: 'Ginger tea', category: 'Tea' })
assert.equal((await call('delete_category', { name: 'Tea', reassign_to: 'Food' })).deleted, true)
assert.equal((await call('list_expenses', { search: 'Ginger tea' })).expenses[0].category, 'Food')
assert.match((await call('delete_category', { name: 'Food', reassign_to: 'Food' })).error, /Choose another/)
await call('delete_expense', { id: cappuccinoAfter.expenses[0].id })
await call('delete_expense', { id: gingerTea.expense.id })
step('creates and deletes categories, reassigning their expenses')

const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10)
const rent = await call('add_recurring_expense', { amount: 15000, title: 'Rent', category: 'Bills', frequency: 'monthly', first_date: tomorrow })
assert.equal(rent.recurring.next_date, tomorrow)
assert.equal((await call('add_recurring_expense', { amount: 15000, title: 'rent', frequency: 'monthly', first_date: tomorrow })).saved, false)
assert.match((await call('add_recurring_expense', { amount: 1, title: 'x', frequency: 'daily', first_date: '2020-01-01' })).error, /today or later/)
assert.equal((await call('list_recurring_expenses')).recurring.length, 1)
assert.equal((await call('stop_recurring_expense', { id: rent.recurring.id })).stopped, true)
assert.equal((await call('list_recurring_expenses')).recurring.length, 0)
step('creates categories, and starts and stops recurring expenses')
const overview = await call('get_overview')
assert.equal(overview.spent_today, 249.5)
assert.equal(overview.today.length, 2)
step('takes a retry for a retry and refuses bad input')

const other = await register({ timeZone: 'America/New_York' })
const theirs = await connect((await signIn(other)).access_token)
assert.equal((await theirs('get_overview')).today.length, 0)
for (const [name, extra] of [['delete_expense', {}], ['update_expense', { title: 'mine' }], ['stop_recurring_expense', {}]]) assert.match((await theirs(name, { id: name === 'stop_recurring_expense' ? rent.recurring.id : lunch.expense.id, ...extra })).error, /not found/)
assert.equal((await call('delete_expense', { id: lunch.expense.id })).deleted, true)
assert.equal((await call('list_expenses')).expenses.length, 1)
step('keeps accounts apart, and deletes')

// Currency and time zone: from the browser at sign-up, then changed by Claude, and the app follows
const theirApp = { authorization: `Bearer ${other.app}`, 'content-type': 'application/json' }
const synced = async () => (await (await fetch(`${BASE}/api/v1/sync`, { headers: theirApp })).json()).data.settings.currency
const shown = async () => { const o = await theirs('get_overview'); return [o.currency, o.time_zone] }
assert.deepEqual([...(await shown()), await synced()], ['USD', 'America/New_York', 'USD'])
const changed = await theirs('update_settings', { currency: 'eur', time_zone: 'Europe/Paris' })
assert.deepEqual([changed.currency, changed.time_zone, changed.before.currency], ['EUR', 'Europe/Paris', 'USD'])
assert.match(changed.note, /not converted/)
assert.equal(await synced(), 'EUR')
assert.equal((await theirs('update_settings', { currency: 'EUR' })).note, undefined)
assert.match((await theirs('update_settings', { currency: 'XYZ' })).error, /ISO 4217/)
assert.match((await theirs('update_settings', { time_zone: 'Mars/Base' })).error, /Unknown time zone/)
assert.match((await theirs('update_settings')).error, /Nothing to change/)
const patch = async (body) => { const r = await fetch(`${BASE}/api/v1/me`, { method: 'PATCH', headers: theirApp, body: JSON.stringify(body) }); return r.ok ? (await r.json()).data.user : r.status }
assert.equal((await patch({ currency: 'GBP', timeZone: 'Europe/London' })).timeZone, 'Europe/London')
assert.deepEqual(await shown(), ['GBP', 'Europe/London'])
assert.equal(await patch({ currency: 'XYZ' }), 400)
assert.equal((await patch({ timeZone: 'Mars/Base' })).timeZone, 'Europe/London', 'an unknown zone changes nothing')
assert.equal((await call('get_overview')).currency, 'INR', 'an app version that sends no zone stays in rupees')
const csv = await (await fetch(`${BASE}/api/v1/export`, { headers: theirApp })).text()
assert.match(csv, /^Date,Time/)
assert.equal((await fetch(`${BASE}/api/v1/export?from=0001-01-01`, { headers: theirApp })).status, 400)
await theirs('update_settings', { time_zone: 'Australia/Sydney' })
const [year, month] = new Date().toISOString().split('-').map(Number)
const firstOfNext = new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10)
assert.equal((await theirs('add_recurring_expense', { amount: 500, title: 'Rent', frequency: 'monthly', first_date: firstOfNext })).recurring.next_date, firstOfNext)
const { recurringRules } = (await (await fetch(`${BASE}/api/v1/sync`, { headers: theirApp })).json()).data
assert.equal(recurringRules[0].paymentMethod, 'card', 'UPI only with rupees')
assert.equal(recurringRules[0].dayOfMonth, 1, 'the 1st in Sydney, though it is still the month before in UTC')
const fromApp = (over) => json('/api/v1/expenses/batch', { operations: [{ opId: randomUUID(), entity: 'recurringRule', op: 'create', ts: new Date().toISOString(), payload: { ...recurringRules[0], id: randomUUID(), dayOfMonth: undefined, ...over } }] }, other.app).then((r) => r.json())
assert.equal((await fromApp()).data.results[0].ok, true)
assert.equal((await fromApp({ nextRunAt: '1000-01-01T09:00:00.000Z' })).data.results[0].ok, false)
const bothRules = (await (await fetch(`${BASE}/api/v1/sync`, { headers: theirApp })).json()).data.recurringRules
assert.deepEqual(bothRules.map((r) => r.dayOfMonth), [1, 1], 'an app version that leaves the day out gets it filled in')
step('takes currency and time zone from the browser, and Claude can change them')

// Amounts beyond 32 bits, as in Vietnamese dong, come back as numbers wherever they are read
await theirs('update_settings', { currency: 'VND', time_zone: 'Asia/Ho_Chi_Minh' })
assert.equal((await theirs('set_budget', { amount: 25_000_000 })).budget, 25_000_000)
const phone = await theirs('add_expense', { amount: 22_000_000, title: 'Phone' })
assert.equal(phone.expense.amount, 22_000_000)
await theirs('add_expense', { amount: 9_999_999_999.99, title: 'House' })
const big = 10_021_999_999.99
assert.equal((await theirs('get_overview')).spent_this_month, big)
assert.equal((await theirs('list_expenses')).total, big)
assert.equal((await theirs('get_spending_summary')).total, big)
assert.match((await theirs('set_budget', { amount: 10_000_000_001 })).error, /10,000,000,000 or less/)
const get = async (path) => { const r = await fetch(`${BASE}/api/v1${path}`, { headers: theirApp }); assert.equal(r.status, 200, path); return (await r.json()).data }
const all = await get('/sync')
assert.ok(all.expenses.some((e) => e.amount === 999_999_999_999) && all.budgets.some((b) => b.amount === 2_500_000_000) && all.recurringRules.every((r) => typeof r.amount === 'number'))
assert.ok((await get('/budget/history')).history.some((h) => h.amount === 2_500_000_000 && h.spent === big * 100))
for (const path of ['/expenses', '/budget', '/recurring', '/dashboard', '/analytics', `/expenses/${phone.expense.id}`]) await get(path)
for (const format of ['csv', 'xlsx', 'pdf']) assert.equal((await fetch(`${BASE}/api/v1/export?format=${format}`, { headers: theirApp })).status, 200)
step('keeps amounts beyond 32 bits exact')

// Kuwait, Bahrain, Oman, Jordan, Tunisia and Libya have a third decimal; everyone else keeps two
await theirs('update_settings', { currency: 'KWD', time_zone: 'Asia/Kuwait' })
assert.equal((await theirs('set_budget', { amount: 500.255 })).budget, 500.255)
const fuel = await theirs('add_expense', { amount: 1.255, title: 'Fuel' })
assert.equal(fuel.expense.amount, 1.255)
assert.equal((await theirs('list_expenses')).expenses.find((e) => e.id === fuel.expense.id).amount, 1.255)
assert.equal((await theirs('update_expense', { id: fuel.expense.id, amount: 2.255 })).expense.amount, 2.255)
const kwdRule = await theirs('add_recurring_expense', { amount: 3.255, title: 'Parking', frequency: 'monthly', first_date: firstOfNext })
assert.equal(kwdRule.recurring.amount, 3.255)
const kwdCsv = await (await fetch(`${BASE}/api/v1/export`, { headers: theirApp })).text()
assert.match(kwdCsv, /2\.255/)
const kwdSynced = await (await fetch(`${BASE}/api/v1/sync`, { headers: theirApp })).json()
assert.ok(kwdSynced.data.expenses.find((e) => e.id === fuel.expense.id).thousandths === 2255)
// An app from before the third decimal, sending amount alone, keeps the exact value when nothing changed
const fuelRow = kwdSynced.data.expenses.find((e) => e.id === fuel.expense.id)
const { thousandths: _dropped, ...fuelWire } = fuelRow
const untouched = await json('/api/v1/expenses/batch', { operations: [{ opId: randomUUID(), entity: 'expense', op: 'update', ts: new Date().toISOString(), payload: fuelWire }] }, other.app).then((r) => r.json())
assert.equal(untouched.data.results[0].ok, true)
assert.equal((await theirs('list_expenses')).expenses.find((e) => e.id === fuel.expense.id).amount, 2.255, 'amount alone, unchanged, keeps the third decimal')
// Switching back to a two-decimal currency does not change what is stored
await theirs('update_settings', { currency: 'USD' })
assert.equal((await theirs('list_expenses')).expenses.find((e) => e.id === fuel.expense.id).amount, 2.255)
step('keeps a third decimal for Kuwait, Bahrain, Oman, Jordan, Tunisia and Libya')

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
for (const s of (await (await fetch(sessionsUrl, { headers: asOther })).json()).data.sessions.filter((s) => s.deviceName === 'Claude connector')) await fetch(`${sessionsUrl}/${s.id}`, { method: 'DELETE', headers: asOther })
const raced = await race[0].json()
assert.equal((await json('/mcp', { jsonrpc: '2.0', id: 1, method: 'tools/list' }, raced.access_token)).status, 401)
assert.equal((await refresh(raced.refresh_token)).status, 400)
step('survives refreshes at once, and removing the session signs Claude out')

// A newcomer opens an account on the same page
const { verifier, challenge } = pkce()
const signup = (fields) => formPost(as.authorization_endpoint, { ...params(challenge), action: 'signup', name: 'New <b>Person</b>', password, ...fields })
const newcomer = `new-${randomUUID()}@test.local`
const short = await signup({ email: newcomer, password: 'short' })
assert.equal(short.status, 400)
const shortPage = await short.text()
assert.ok(shortPage.includes('at least 8 characters') && shortPage.includes('New &lt;b&gt;') && !shortPage.includes('value="short"'))
const signupPage = await fetch(`${as.authorization_endpoint}?${new URLSearchParams({ ...params(challenge), screen: 'signup' })}`)
const script = /<script>(.*?)<\/script>/.exec(await signupPage.text())[1]
assert.ok(signupPage.headers.get('content-security-policy').includes(`script-src 'sha256-${createHash('sha256').update(script).digest('base64')}'`), 'only that script may run')
const welcomed = await signup({ email: newcomer, timeZone: 'Asia/Tokyo' })
assert.equal(welcomed.status, 303)
const started = await (await exchange(new URL(welcomed.headers.get('location')).searchParams.get('code'), verifier)).json()
const starter = await connect(started.access_token)
assert.equal((await starter('list_categories')).categories.length, 10)
const tokyo = await starter('get_overview')
assert.deepEqual([tokyo.currency, tokyo.time_zone, tokyo.date], ['JPY', 'Asia/Tokyo', new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tokyo' })])
assert.equal((await signup({ email: newcomer })).status, 409)
step('opens an account from the connect page')

const victim = await register()
const guess = (path) => formPost(BASE + path, { ...params(pkce().challenge), action: 'allow', email: victim.email, password: 'guess' })
for (let i = 0; i < 7; i++) assert.equal((await formPost(as.authorization_endpoint, { ...params(pkce().challenge), action: 'deny', email: '' })).status, 303)
for (let i = 0; i < 5; i++) assert.equal((await guess('/oauth/authorize')).status, 401)
assert.equal((await guess('/OAuth/Authorize/')).status, 429)
const appLogin = await json('/api/v1/auth/login', { email: victim.email.toUpperCase(), password })
assert.equal(appLogin.status, 429, 'the app login shares the limit')
assert.ok(Number(appLogin.headers.get('retry-after')) > 0)
assert.equal((await fetch(as.token_endpoint, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{' })).status, 400)
step('limits password guesses in any spelling and on both pages, and answers bad JSON with 400')
console.log(`\n${passed} steps passed`)
