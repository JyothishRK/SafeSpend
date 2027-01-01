import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

/** The database is down, and nothing may even ask for it. */
const database = vi.hoisted(() => vi.fn())
vi.mock('./lib/prisma.js', () => ({
  prisma: new Proxy({}, { get: (_target, name) => (database(name), undefined) }),
}))

let server: Server
let base: string
beforeAll(async () => {
  process.env.JWT_SECRET ??= 'test-secret'
  process.env.MAINTENANCE = 'on'
  process.env.CORS_ORIGIN = 'https://app.example'
  const { createApp } = await import('./app.js')
  server = createApp().listen(0)
  await new Promise((done) => server.once('listening', done))
  base = `http://localhost:${(server.address() as AddressInfo).port}`
})
afterAll(() => {
  server.close()
  expect(database).not.toHaveBeenCalled()
})

it.each(['/api/v1/auth/refresh', '/api/v1/auth/login', '/api/v1/expenses/batch'])('%s answers 503, readable by the app', async (path) => {
  const res = await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://app.example' }, body: '{}' })
  expect(res.status).toBe(503)
  expect(res.headers.get('retry-after')).toBe('60')
  expect(res.headers.get('access-control-allow-origin')).toBe('https://app.example')
  expect(await res.json()).toMatchObject({ error: { code: 'UNAVAILABLE', message: expect.stringContaining('maintenance') } })
})

it('stays healthy for the host, and keeps the public pages', async () => {
  expect((await fetch(`${base}/health`)).status).toBe(200)
  expect((await fetch(`${base}/support.html`)).status).toBe(200)
})

it('shows a page instead of the sign-in', async () => {
  for (const method of ['GET', 'POST']) {
    const res = await fetch(`${base}/oauth/authorize?client_id=x`, { method })
    expect(res.status).toBe(503)
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'")
    expect(await res.text()).toContain('maintenance')
  }
})

it('never tells Claude that its sign-in is no longer good', async () => {
  const res = await fetch(`${base}/oauth/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: 'x' }) })
  expect(res.status).toBe(503)
  expect(await res.json()).toMatchObject({ error: 'temporarily_unavailable' })
  expect((await fetch(`${base}/mcp`, { method: 'POST' })).status).toBe(401)
})

it('keeps the tools listed, and each one answers with the maintenance message', async () => {
  const client = new Client({ name: 'test', version: '1' })
  // Expired or not, the token is not looked at.
  await client.connect(new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { authorization: 'Bearer expired' } } }))
  const { tools } = await client.listTools()
  expect(tools.length).toBeGreaterThan(0)
  for (const { name } of tools) {
    const result = await client.callTool({ name, arguments: {} })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result.content)).toMatch(/maintenance.*Nothing was read, saved or changed/)
  }
  await client.close()
})
