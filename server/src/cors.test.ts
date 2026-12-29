import type { AddressInfo } from 'node:net'
import type { Server } from 'node:http'
import { afterAll, beforeAll, expect, it, vi } from 'vitest'

/** A preflight is answered by CORS alone, so nothing here may reach the database. */
vi.mock('./lib/prisma.js', () => ({
  prisma: new Proxy({}, { get: () => { throw new Error('database touched') } }),
}))

let server: Server
let base: string
beforeAll(async () => {
  process.env.JWT_SECRET ??= 'test-secret'
  process.env.CORS_ORIGIN = 'https://app.example'
  const { createApp } = await import('./app.js')
  server = createApp().listen(0)
  await new Promise((done) => server.once('listening', done))
  base = `http://localhost:${(server.address() as AddressInfo).port}`
})
afterAll(() => server.close())

it('lets the browser keep a preflight answer for a day', async () => {
  const res = await fetch(`${base}/api/v1/expenses`, {
    method: 'OPTIONS',
    headers: {
      origin: 'https://app.example',
      'access-control-request-method': 'POST',
      'access-control-request-headers': 'content-type',
    },
  })
  expect(res.status).toBe(204)
  expect(res.headers.get('access-control-allow-origin')).toBe('https://app.example')
  expect(res.headers.get('access-control-allow-credentials')).toBe('true')
  expect(res.headers.get('access-control-max-age')).toBe('86400')
})
