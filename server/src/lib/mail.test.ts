import { readFileSync } from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'

// The real Apps Script file, run against stand-ins for Google's services.
const props = new Map<string, string>()
const sent: Record<string, string>[] = []
let quotaLeft = true
const script = new Function(
  'PropertiesService', 'Utilities', 'MailApp', 'ContentService', 'console',
  `${readFileSync(new URL('../../scripts/gmail-mailer.gs', import.meta.url), 'utf8')}\nreturn { setup, doPost }`,
)(
  { getScriptProperties: () => ({ getProperty: (k: string) => props.get(k) ?? null, setProperty: (k: string, v: string) => props.set(k, v) }) },
  { getUuid: () => crypto.randomUUID() },
  {
    getRemainingDailyQuota: () => 100,
    sendEmail: (mail: Record<string, string>) => {
      if (!quotaLeft) throw new Error('Service invoked too many times for one day: email.')
      sent.push(mail)
    },
  },
  { MimeType: { JSON: 'json' }, createTextOutput: (body: string) => ({ body, setMimeType() { return this } }) },
  { log: () => {} },
) as { setup: () => void; doPost: (e: unknown) => { body: string } }

let server: Server
let signInPage = false
let mail: typeof import('./mail.js')
let env: typeof import('../env.js').env

beforeAll(async () => {
  let answer = ''
  // Like Google: a POST is answered with a redirect, and the result is read from there.
  server = createServer((req, res) => {
    if (signInPage) return void res.end('<html>Sign in</html>')
    if (req.method === 'GET') return void res.end(answer)
    let body = ''
    req.on('data', (c) => (body += c)).on('end', () => {
      answer = script.doPost({ postData: { contents: body } }).body
      res.writeHead(302, { Location: '/result' }).end()
    })
  })
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  script.setup()
  vi.stubEnv('JWT_SECRET', 'test')
  mail = await import('./mail.js')
  env = (await import('../env.js')).env
})

beforeEach(() => {
  sent.length = 0
  quotaLeft = true
  signInPage = false
  env.gmailScriptUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/exec`
  env.gmailScriptKey = props.get('KEY')
  env.resendApiKey = env.mailFrom = undefined
})

afterAll(() => {
  server.close()
  vi.unstubAllEnvs()
})

describe('reset mail through Gmail', () => {
  it('sends the mail', async () => {
    expect(mail.canSendMail()).toBe(true)
    await mail.sendMail('a@example.com', 'Hello', 'Text')
    expect(sent).toEqual([{ to: 'a@example.com', subject: 'Hello', body: 'Text', name: 'SafeSpend' }])
  })

  it('refuses a wrong key', async () => {
    env.gmailScriptKey = 'wrong'
    await expect(mail.sendMail('a@example.com', 'Hello', 'Text')).rejects.toThrow('Wrong key')
    expect(sent).toEqual([])
  })

  it('reports a used-up daily limit', async () => {
    quotaLeft = false
    await expect(mail.sendMail('a@example.com', 'Hello', 'Text')).rejects.toThrow('too many times')
  })

  it("does not take Google's sign-in page for success", async () => {
    signInPage = true
    await expect(mail.sendMail('a@example.com', 'Hello', 'Text')).rejects.toThrow('no valid answer')
  })

  it('stays off until both values are set', () => {
    env.gmailScriptKey = undefined
    expect(mail.canSendMail()).toBe(false)
  })

  it('keeps the key when setup runs again', () => {
    script.setup()
    expect(props.get('KEY')).toBe(env.gmailScriptKey)
  })
})
