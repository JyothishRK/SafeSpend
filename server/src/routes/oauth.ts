/**
 * OAuth 2.1 for the Claude connector: authorization code + PKCE for public clients.
 *
 * No client secrets and no client table. Registration (RFC 7591) hands every client the same
 * public id, because what protects a sign-in is the redirect allowlist below plus PKCE.
 * Refresh tokens share the refresh_token table, their hash stored under a prefix, so a connector token
 * can never be traded for an app session at /api/v1/auth/refresh, or the reverse.
 */
import { createHash } from 'node:crypto'
import express, { Router, type Request, type Response } from 'express'
import { z } from 'zod'
import { env } from '../env.js'
import { boundedArray } from '../lib/bounded.js'
import { FALLBACK_CURRENCY } from '../lib/currencies.js'
import { DEFAULT_CATEGORIES } from '../lib/defaultCategories.js'
import { HttpError } from '../lib/errors.js'
import { ICON_SVG } from '../lib/icon.js'
import { canSendMail } from '../lib/mail.js'
import { checkLogin } from '../lib/password.js'
import { prisma } from '../lib/prisma.js'
import { forgetSessions } from '../lib/sessions.js'
import { newOpaqueToken, sha256, signMcpToken } from '../lib/tokens.js'
import * as limits from '../middleware/limits.js'
import { createUser, registerSchema, requestPasswordReset, withPasswordHash } from './auth.js'

export const MCP_URL = `${env.publicUrl}/mcp`
export const RESOURCE_METADATA_URL = `${env.publicUrl}/.well-known/oauth-protected-resource/mcp`
const SCOPE = 'expenses'
const CLIENT_ID = 'safespend-public-client'
const ACCESS_TTL_S = 60 * 60
const CODE_TTL_MS = 5 * 60_000
const ROTATION_GRACE_MS = 2 * 60_000
const HOSTED_CALLBACKS = [
  'https://claude.ai/api/mcp/auth_callback',
  'https://claude.com/api/mcp/auth_callback',
]

/** The app looks up bare sha256 hex, which can never equal a value that starts with "mcp:". */
const refreshHash = (token: string) => `mcp:${sha256(token)}`

function isLoopback(uri: string): boolean {
  // Native clients such as Claude Code listen on a random local port (RFC 8252 §7.3).
  return /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?\/callback$/.test(uri)
}
const isAllowedRedirect = (uri: string) => HOSTED_CALLBACKS.includes(uri) || isLoopback(uri)

const isOurResource = (value: string | undefined) => !value || value.replace(/\/$/, '') === MCP_URL

interface Grant {
  userId: string
  redirectUri: string
  challenge: string
  expiresAt: number
}
/** Codes live for minutes and are used once. In memory is enough for a single instance. */
const codes = new Map<string, Grant>()
setInterval(() => {
  for (const [key, g] of codes) if (g.expiresAt < Date.now()) codes.delete(key)
}, 60_000).unref()

export const oauthRouter = Router()

// ---------- Discovery ----------
oauthRouter.get(
  ['/.well-known/oauth-protected-resource', '/.well-known/oauth-protected-resource/mcp'],
  (_req, res) => {
    res.json({
      resource: MCP_URL,
      resource_name: 'SafeSpend',
      authorization_servers: [env.publicUrl],
      scopes_supported: [SCOPE],
      bearer_methods_supported: ['header'],
    })
  },
)

oauthRouter.get('/.well-known/oauth-authorization-server', (_req, res) => {
  res.json({
    issuer: env.publicUrl,
    authorization_endpoint: `${env.publicUrl}/oauth/authorize`,
    token_endpoint: `${env.publicUrl}/oauth/token`,
    registration_endpoint: `${env.publicUrl}/oauth/register`,
    revocation_endpoint: `${env.publicUrl}/oauth/revoke`,
    scopes_supported: [SCOPE],
    response_types_supported: ['code'],
    grant_types_supported: ['authorization_code', 'refresh_token'],
    token_endpoint_auth_methods_supported: ['none'],
    revocation_endpoint_auth_methods_supported: ['none'],
    code_challenge_methods_supported: ['S256'],
  })
})

// ---------- Registration ----------
const registration = z.object({
  redirect_uris: boundedArray(z.string().max(500), 10).refine((uris) => uris.length > 0),
  client_name: z.string().max(200).optional(),
})

oauthRouter.post('/oauth/register', limits.oauthMachine, (req, res) => {
  const input = registration.safeParse(req.body)
  if (!input.success || !input.data.redirect_uris.every(isAllowedRedirect)) {
    oauthError(res, 400, 'invalid_redirect_uri', 'Only Claude callback addresses can be registered')
    return
  }
  noStore(res)
  res.status(201).json({
    client_id: CLIENT_ID,
    client_id_issued_at: Math.floor(Date.now() / 1000),
    ...(input.data.client_name && { client_name: input.data.client_name }),
    redirect_uris: input.data.redirect_uris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
    scope: SCOPE,
  })
})

// ---------- Sign-in page ----------
const authorizeSchema = z.object({
  response_type: z.string().optional(),
  client_id: z.string(),
  redirect_uri: z.string(),
  code_challenge: z.string().optional(),
  code_challenge_method: z.string().optional(),
  state: z.string().max(4000).optional(),
  scope: z.string().max(500).optional(),
  resource: z.string().max(500).optional(),
})
type AuthorizeParams = z.infer<typeof authorizeSchema>

function backToClient(res: Response, p: AuthorizeParams, result: Record<string, string>) {
  const url = new URL(p.redirect_uri)
  for (const [k, v] of Object.entries(result)) url.searchParams.set(k, v)
  if (p.state !== undefined) url.searchParams.set('state', p.state)
  noStore(res)
  res.redirect(303, url.toString())
}

/** Null when the request was answered here. A bad client or redirect is never redirected to. */
function checkAuthorize(source: unknown, res: Response): AuthorizeParams | null {
  const parsed = authorizeSchema.safeParse(source)
  if (!parsed.success || parsed.data.client_id !== CLIENT_ID || !isAllowedRedirect(parsed.data.redirect_uri)) {
    sendPage(res, 400, '<div class="card plain"><h1>This link is not valid</h1><p>Start again from the connector settings in Claude.</p></div>')
    return null
  }
  const p = parsed.data
  if (p.response_type !== 'code') backToClient(res, p, { error: 'unsupported_response_type' })
  else if (p.code_challenge_method !== 'S256' || !/^[A-Za-z0-9_-]{43}$/.test(p.code_challenge ?? ''))
    backToClient(res, p, { error: 'invalid_request', error_description: 'PKCE with S256 is required' })
  else if (!isOurResource(p.resource)) backToClient(res, p, { error: 'invalid_target' })
  else return p
  return null
}

oauthRouter.get('/oauth/authorize', limits.oauthPages, (req, res) => {
  const p = checkAuthorize(req.query, res)
  if (p) sendPage(res, 200, accountForm(p, req.query.screen === 'signup' ? 'signup' : 'login'))
})

const form = express.urlencoded({ extended: false, limit: '20kb' })

oauthRouter.post('/oauth/authorize', limits.oauthPages, form, async (req, res) => {
  const p = checkAuthorize(req.body, res)
  if (!p) return
  const body = req.body as Record<string, unknown>
  if (body.action === 'deny') {
    backToClient(res, p, { error: 'access_denied' })
    return
  }
  const screen = body.action === 'signup' ? 'signup' : 'login'
  let user: { id: string }
  try {
    user = screen === 'signup' ? await signUp(req, res) : await signIn(req, res)
  } catch (err) {
    // Shown on the page, with what was typed except the password.
    if (!(err instanceof HttpError) && !(err instanceof z.ZodError)) throw err
    const status = err instanceof HttpError ? err.status : 400
    const message = err instanceof HttpError ? err.message : (err.issues[0]?.message ?? 'Check your details')
    sendPage(res, status, accountForm(p, screen, message, body))
    return
  }
  const { token, hash } = newOpaqueToken()
  codes.set(hash, {
    userId: user.id,
    redirectUri: p.redirect_uri,
    challenge: p.code_challenge!,
    expiresAt: Date.now() + CODE_TTL_MS,
  })
  backToClient(res, p, { code: token })
})

async function signIn(req: Request, res: Response) {
  limits.passwordAttempts(req, res, () => {})
  const { email, password } = req.body as Record<string, unknown>
  const user =
    typeof email === 'string'
      ? await prisma.user.findUnique({ where: { email: email.trim().toLowerCase() } })
      : null
  const known = typeof password === 'string' && password.length <= 200
  if (!known || !(await checkLogin(password, user?.passwordHash)) || !user) {
    throw new HttpError('UNAUTHORIZED', 'Incorrect email or password')
  }
  return user
}

const signUpSchema = registerSchema.extend({
  name: z.string().trim().min(2, 'Enter your name').max(80),
  email: z.string().trim().email('Enter a valid email address').max(320).toLowerCase(),
  password: z.string().min(8, 'Use at least 8 characters for the password').max(200),
})

/** Someone who finds SafeSpend in Claude first can open an account without leaving the page. */
async function signUp(req: Request, res: Response) {
  const input = signUpSchema.parse(req.body)
  limits.signUps(req, res, () => {})
  const account = await withPasswordHash(input)
  return prisma.$transaction(async (tx) => {
    const user = await createUser({ ...account, ...(!input.timeZone && { currency: FALLBACK_CURRENCY }) }, tx)
    await tx.category.createMany({ data: DEFAULT_CATEGORIES.map((c) => ({ ...c, userId: user.id })) })
    return user
  }, { timeout: 15_000 })
}

// ---------- Forgotten password ----------
// The mail's link opens the web app, where the new password is set.
const forgotForm = (error = '') => `<div class="card plain"><h1>Forgot your password?</h1>
<p>Enter your email, and we'll send you a link to choose a new one.</p>
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
<form method="post" action="/forgot-password"><label for="email">Email</label><input id="email" name="email" type="email" inputmode="email" autocapitalize="none" autocomplete="username" required>
<button>Send reset link</button></form></div>`

oauthRouter.get('/forgot-password', limits.oauthPages, (_req, res) => {
  sendPage(res, 200, forgotForm(), 'Forgot password')
})

oauthRouter.post('/forgot-password', limits.oauthPages, form, async (req, res) => {
  try {
    limits.resetRequests(req, res, () => {})
    await requestPasswordReset(req.body ?? {})
  } catch (err) {
    if (!(err instanceof HttpError) && !(err instanceof z.ZodError)) throw err
    const [status, message] = err instanceof HttpError ? [err.status, err.message] : [400, 'Enter a valid email address']
    sendPage(res, status, forgotForm(message), 'Forgot password')
    return
  }
  // The same for every email, so that it does not tell who has an account.
  sendPage(
    res,
    200,
    '<div class="card plain"><h1>Check your email</h1><p>If that email has an account, a reset link from SafeSpend is on its way. It can take a few minutes, so check your spam folder too. The link works for 1 hour. After you choose a new password, go back to Claude and connect again.</p></div>',
    'Check your email',
  )
})

// ---------- Tokens ----------
function newRefreshToken(userId: string, familyId: string) {
  const { token } = newOpaqueToken()
  return {
    token,
    row: {
      userId,
      tokenHash: refreshHash(token),
      familyId,
      expiresAt: new Date(Date.now() + env.refreshTokenTtlMs),
    },
  }
}

function sendTokens(res: Response, userId: string, familyId: string, refreshToken: string) {
  noStore(res)
  res.json({
    access_token: signMcpToken(userId, familyId, MCP_URL, ACCESS_TTL_S),
    token_type: 'Bearer',
    expires_in: ACCESS_TTL_S,
    refresh_token: refreshToken,
    scope: SCOPE,
  })
}

oauthRouter.post('/oauth/token', limits.oauthMachine, form, async (req, res) => {
  const body = (req.body ?? {}) as Record<string, unknown>
  const text = (key: string) => (typeof body[key] === 'string' ? (body[key] as string) : undefined)
  if (text('client_id') !== CLIENT_ID) return oauthError(res, 401, 'invalid_client', 'Unknown client')
  if (!isOurResource(text('resource'))) return oauthError(res, 400, 'invalid_target', 'Unknown resource')
  if (text('grant_type') === 'authorization_code') return exchangeCode(req, res, text)
  if (text('grant_type') === 'refresh_token') return rotate(res, text('refresh_token'))
  oauthError(res, 400, 'unsupported_grant_type', 'Use authorization_code or refresh_token')
})

async function exchangeCode(req: Request, res: Response, text: (key: string) => string | undefined) {
  const key = sha256(text('code') ?? '')
  const grant = codes.get(key)
  codes.delete(key) // one try, right or wrong
  const challenge = createHash('sha256').update(text('code_verifier') ?? '').digest('base64url')
  if (
    !grant ||
    grant.expiresAt < Date.now() ||
    grant.redirectUri !== text('redirect_uri') ||
    grant.challenge !== challenge
  ) {
    return oauthError(res, 400, 'invalid_grant', 'This code is invalid or has expired')
  }
  const familyId = crypto.randomUUID()
  const { token, row } = newRefreshToken(grant.userId, familyId)
  await prisma.refreshToken.create({ data: row })
  // The session has the family's id, so that removing it in the app also signs the connector out.
  await prisma.session.create({
    data: { id: familyId, userId: grant.userId, deviceName: 'Claude connector', userAgent: req.headers['user-agent']?.slice(0, 255) },
  })
  sendTokens(res, grant.userId, familyId, token)
}

/** Same rotation rules as /api/v1/auth/refresh: single use, a short grace, reuse kills the family. */
async function rotate(res: Response, presented: string | undefined) {
  const invalid = () => oauthError(res, 400, 'invalid_grant', 'Sign in again')
  if (!presented) return oauthError(res, 400, 'invalid_request', 'refresh_token is missing')
  const old = await prisma.refreshToken.findUnique({ where: { tokenHash: refreshHash(presented) } })
  if (!old || old.expiresAt < new Date()) return invalid()

  const next = newRefreshToken(old.userId, old.familyId)
  if (!old.revokedAt) {
    // Of two requests at once only one rotates the row. The other waits on its lock and then sees the
    // new token. Both writes commit together, so a restart cannot leave the family without one.
    const won = await prisma.$transaction(async (tx) => {
      const { count } = await tx.refreshToken.updateMany({
        where: { id: old.id, revokedAt: null },
        data: { revokedAt: new Date(), replacedBy: next.row.tokenHash },
      })
      if (count === 1) await tx.refreshToken.create({ data: next.row })
      return count === 1
    })
    if (won) return sendTokens(res, old.userId, old.familyId, next.token)
  } else if (!old.replacedBy || Date.now() - old.revokedAt.getTime() >= ROTATION_GRACE_MS) {
    await prisma.refreshToken.updateMany({
      where: { userId: old.userId, familyId: old.familyId, revokedAt: null },
      data: { revokedAt: new Date() },
    })
    forgetSessions()
    return invalid()
  }
  // Inside the grace: a client that lost the answer may retry, unless the family was signed out.
  const live = await prisma.refreshToken.count({ where: { userId: old.userId, familyId: old.familyId, revokedAt: null } })
  if (!live) return invalid()
  await prisma.refreshToken.create({ data: next.row })
  sendTokens(res, old.userId, old.familyId, next.token)
}

// RFC 7009: always 200, so that a caller learns nothing about a token.
oauthRouter.post('/oauth/revoke', limits.oauthMachine, form, async (req, res) => {
  const token = (req.body as { token?: unknown } | undefined)?.token
  if (typeof token === 'string') {
    const row = await prisma.refreshToken.findUnique({ where: { tokenHash: refreshHash(token) } })
    if (row) {
      await prisma.refreshToken.updateMany({
        where: { userId: row.userId, familyId: row.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      })
      forgetSessions()
    }
  }
  res.status(200).end()
})

// ---------- Helpers ----------
function noStore(res: Response) {
  res.set({ 'Cache-Control': 'no-store', Pragma: 'no-cache' })
}

function oauthError(res: Response, status: number, error: string, description: string) {
  noStore(res)
  res.status(status).json({ error, error_description: description })
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

function accountForm(
  p: AuthorizeParams,
  screen: 'login' | 'signup',
  error = '',
  typed: Record<string, unknown> = {},
): string {
  const params = Object.entries(p).filter((e): e is [string, string] => e[1] !== undefined)
  const hidden = params.map(([k, v]) => `<input type="hidden" name="${k}" value="${esc(v)}">`).join('')
  const other = screen === 'login' ? 'signup' : 'login'
  const switchTo = `/oauth/authorize?${new URLSearchParams([...params, ['screen', other]]).toString()}`
  const was = (key: string) => (typeof typed[key] === 'string' ? esc((typed[key] as string).slice(0, 320)) : '')
  const host = new URL(p.redirect_uri).host
  const app = isLoopback(p.redirect_uri) ? 'an app on this computer' : 'Claude'
  const signup = screen === 'signup'
  return `<div class="card">
<section class="form">
<div class="link"><span class="logo">${ICON_SVG}</span><span class="dots" aria-hidden="true"></span><span class="host">${esc(host)}</span></div>
<h1>${signup ? 'Create your account' : `Connect SafeSpend to ${app}`}</h1>
<p>${signup ? 'Free, and it connects in the same step.' : 'Sign in with your SafeSpend account.'} ${app === 'Claude' ? 'Claude' : 'It'} will be able to see and change your budget and expenses.</p>
${isLoopback(p.redirect_uri) ? '<p class="note">Continue only if you just started this from an app on your own computer.</p>' : ''}
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
<form method="post" action="/oauth/authorize">${hidden}
${signup ? `<input type="hidden" name="timeZone" id="zone"><label for="name">Name</label><input id="name" name="name" autocomplete="name" required minlength="2" maxlength="80" value="${was('name')}">` : ''}
<label for="email">Email</label><input id="email" name="email" type="email" inputmode="email" autocapitalize="none" autocomplete="${signup ? 'email' : 'username'}" required value="${was('email')}">
<div class="row"><label for="password">Password</label>${signup ? '<span id="hint">At least 8 characters</span>' : canSendMail() ? `<a href="/forgot-password" target="_blank" rel="noopener">Forgot password?</a>` : ''}</div>
<input id="password" name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required${signup ? ' minlength="8" aria-describedby="hint"' : ''}>
<button name="action" value="${signup ? 'signup' : 'allow'}">${signup ? 'Create account and connect' : 'Sign in and connect'}</button>
<button name="action" value="deny" class="quiet" formnovalidate>Cancel</button>
</form>${signup ? `<script>${ZONE_SCRIPT}</script>` : ''}
<p class="switch">${signup ? 'Already have an account?' : 'New to SafeSpend?'} <a href="${esc(switchTo)}">${signup ? 'Sign in' : 'Create an account'}</a></p>
</section>
<aside>
<div class="today" aria-hidden="true"><small>For example</small><b>1,967</b><span>safe to spend today</span><div class="bars">${EXAMPLE_BARS}</div></div>
<h2>Once connected, ${app === 'Claude' ? 'Claude' : 'it'} can</h2>
<ul><li>${TICK}See your budget and expenses</li><li>${TICK}Add, change or delete them for you</li><li>${TICK}Change your currency and time zone</li></ul>
<h2>It can't</h2>
<ul class="no"><li>${CROSS}Move money or reach your bank</li><li>${CROSS}See your password</li></ul>
<p>Sign it out at any time in SafeSpend, under Profile.</p>
</aside>
</div>
<footer>${signup ? 'By creating an account you agree to the' : ''} <a href="/terms.html" target="_blank" rel="noopener">${signup ? 'terms' : 'Terms'}</a> ${signup ? 'and the' : '·'} <a href="/privacy.html" target="_blank" rel="noopener">${signup ? 'privacy policy' : 'Privacy policy'}</a></footer>`
}

/** The page's only script. It fills in the time zone, from which a new account also gets its currency. */
const ZONE_SCRIPT = "document.getElementById('zone').value=Intl.DateTimeFormat().resolvedOptions().timeZone||''"
const ZONE_SCRIPT_HASH = createHash('sha256').update(ZONE_SCRIPT).digest('base64')

const mark = (path: string) =>
  `<svg viewBox="0 0 20 20" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${path}"/></svg>`
const TICK = mark('M4.5 10.5l3.5 3.5 7.5-8')
const CROSS = mark('M5.5 5.5l9 9M14.5 5.5l-9 9')
/** A picture of a month: days that went by, today, and what is left. */
const EXAMPLE_BARS = [21, 31, 55, 45, 27, 59, 15, 63, 21, 31, 55, 45, 27, 59, 100, 100, 100, 100]
  .map((h, i) => `<i style="height:${h}%"${i === 14 ? ' class="now"' : i > 14 ? ' class="next"' : ''}></i>`)
  .join('')

// The app's own colors (src/index.css): Porcelain, and Obsidian in the dark.
const STYLE = `:root{color-scheme:light dark;--bg:#f4f5f6;--card:#fff;--ink:#111417;--muted:#5c636b;--line:#d6dade;--fill:#f4f5f6;--main:#0b7468;--on:#fff;--err:#b3261e;--side:#0b7468;--side-ink:#fff;--side-dim:#cfe8e3;--bar:#ffffff55;--next:#ffffff26}
@media(prefers-color-scheme:dark){:root{--bg:#0b0c0e;--card:#131518;--ink:#f4f5f6;--muted:#9da3ab;--line:#2a2e33;--fill:#0b0c0e;--main:#3ddbb4;--on:#04261f;--err:#ff8a80;--side:#1b1e22;--side-ink:#f4f5f6;--side-dim:#a9afb8;--bar:#474d55;--next:#2a2e33}}
*{box-sizing:border-box;margin:0}body{min-height:100vh;min-height:100dvh;padding:24px 16px;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:16px/1.5 -apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Inter,sans-serif;-webkit-font-smoothing:antialiased}
main{width:100%;max-width:420px;margin:auto}.card{background:var(--card);border-radius:28px;overflow:hidden;box-shadow:0 1px 2px #1018160d,0 16px 48px #10181614}
.form{padding:28px 24px 24px}.link{display:flex;align-items:center;gap:12px;margin-bottom:24px}.logo svg{display:block;width:48px;height:48px}.dots{width:32px;border-top:3px dotted var(--muted)}.host{padding:7px 14px;border-radius:99px;background:var(--fill);border:1px solid var(--line);font-weight:600;font-size:15px}
h1{font-size:28px;line-height:1.15;letter-spacing:-.025em;font-weight:700;text-wrap:balance}h1+p{margin:8px 0 0;color:var(--muted)}.plain{padding:32px 28px}
.note,.error{margin-top:16px;padding:12px 14px;border-radius:14px;background:var(--fill);font-size:15px}.error{color:var(--err);font-weight:600}
form{margin-top:22px}label{display:block;font-weight:600;font-size:14px}input:not([type=hidden]){display:block;width:100%;height:50px;margin:6px 0 16px;padding:0 14px;font:inherit;color:inherit;background:var(--fill);border:1px solid var(--line);border-radius:14px}
input:focus{outline:2px solid var(--main);outline-offset:-1px;border-color:transparent}.row{display:flex;justify-content:space-between;align-items:baseline;gap:12px;font-size:14px;color:var(--muted)}.row label{color:var(--ink)}
button{width:100%;height:52px;margin-top:6px;border:0;border-radius:16px;font:inherit;font-weight:600;background:var(--main);color:var(--on);cursor:pointer}button:hover{filter:brightness(1.06)}button:active{transform:scale(.985)}
.quiet{height:44px;margin-top:4px;background:none;color:var(--muted)}a{color:var(--main);font-weight:600;text-decoration:none}a:hover{text-decoration:underline}.switch{margin-top:12px;text-align:center;font-size:15px;color:var(--muted)}
aside{padding:26px 24px;background:var(--side);color:var(--side-ink)}.today{display:none}h2{font-size:15px;font-weight:600;color:var(--side-dim)}ul{list-style:none;padding:0;margin:8px 0 20px}li{display:flex;gap:10px;padding:4px 0;font-weight:500}li svg{flex:none;margin-top:2px}.no svg{color:var(--side-dim)}aside>p{font-size:14px;color:var(--side-dim)}
footer{margin-top:18px;text-align:center;font-size:14px;color:var(--muted)}footer a{color:inherit;font-weight:500;text-decoration:underline;text-underline-offset:3px}
a:focus-visible,button:focus-visible{outline:3px solid var(--main);outline-offset:3px;border-radius:14px}
@media(min-width:860px){main:has(aside){max-width:920px}.card:has(aside){display:grid;grid-template-columns:1.12fr 1fr}.form{padding:40px}aside{padding:40px;display:flex;flex-direction:column}.today{display:block;margin-bottom:auto;padding-bottom:32px}.today small{font-size:14px;color:var(--side-dim)}.today b{display:block;margin-top:6px;font-size:68px;line-height:1;letter-spacing:-.05em;font-weight:700}.today span{display:block;margin-top:8px;font-size:18px;font-weight:500;color:var(--side-dim)}.bars{display:flex;align-items:flex-end;gap:5px;height:72px;margin-top:22px}.bars i{flex:1;border-radius:4px;background:var(--bar)}.bars .now{background:var(--side-ink)}.bars .next{background:var(--next)}}
@media(prefers-reduced-motion:reduce){button:active{transform:none}}`

function sendPage(res: Response, status: number, body: string, title = 'Connect SafeSpend') {
  noStore(res)
  res.set({
    // No form-action: browsers apply it to every redirect after the form, and Claude's callback may go on
    // to open its own app. The page runs only the script with this hash and escapes all input.
    'Content-Security-Policy': `default-src 'none'; script-src 'sha256-${ZONE_SCRIPT_HASH}'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; base-uri 'none'`,
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
  })
  res
    .status(status)
    .type('html')
    .send(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title><link rel="icon" type="image/svg+xml" href="/favicon.svg"><style>${STYLE}</style></head><body><main>${body}</main></body></html>`,
    )
}
