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
import { DEFAULT_CATEGORIES } from '../lib/defaultCategories.js'
import { HttpError } from '../lib/errors.js'
import { checkLogin } from '../lib/password.js'
import { prisma } from '../lib/prisma.js'
import { forgetSessions } from '../lib/sessions.js'
import { newOpaqueToken, sha256, signMcpToken } from '../lib/tokens.js'
import * as limits from '../middleware/limits.js'
import { createUser, registerSchema } from './auth.js'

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
    sendPage(res, 400, '<h1>This link is not valid</h1><p>Start again from the connector settings in Claude.</p>')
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
  return prisma.$transaction(async (tx) => {
    const user = await createUser(input, tx)
    await tx.category.createMany({ data: DEFAULT_CATEGORIES.map((c) => ({ ...c, userId: user.id })) })
    return user
  })
}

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
  const live = await prisma.refreshToken.count({ where: { familyId: old.familyId, revokedAt: null } })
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
  const signup = screen === 'signup'
  return `<h1>${signup ? 'Create your SafeSpend account' : 'Connect SafeSpend'}</h1>
<p>This lets the app at <strong>${esc(host)}</strong> see your budget and expenses, and add, change or delete them for you. It cannot move money.</p>
${isLoopback(p.redirect_uri) ? '<p class="note">This is an app on your own computer. Continue only if you just started this from it.</p>' : ''}
${error ? `<p class="error" role="alert">${esc(error)}</p>` : ''}
<form method="post" action="/oauth/authorize">${hidden}
${signup ? `<label>Name<input name="name" autocomplete="name" required minlength="2" maxlength="80" value="${was('name')}"></label>` : ''}
<label>Email<input name="email" type="email" autocomplete="${signup ? 'email' : 'username'}" required value="${was('email')}"></label>
<label>Password<input name="password" type="password" autocomplete="${signup ? 'new-password' : 'current-password'}" required${signup ? ' minlength="8"' : ''}>${signup ? '<small>At least 8 characters</small>' : ''}</label>
<button name="action" value="${signup ? 'signup' : 'allow'}">${signup ? 'Create account and connect' : 'Sign in and connect'}</button>
<button name="action" value="deny" class="quiet" formnovalidate>Cancel</button>
</form>
<p class="switch">${signup ? 'Already have an account?' : 'New to SafeSpend?'} <a href="${esc(switchTo)}">${signup ? 'Sign in' : 'Create an account'}</a></p>
<p class="switch"><small>${signup ? 'By creating an account you agree to the' : 'Read the'} <a href="${esc(env.appUrl)}/terms.html" target="_blank" rel="noopener">terms</a> and <a href="${esc(env.appUrl)}/privacy.html" target="_blank" rel="noopener">privacy policy</a>.</small></p>`
}

const STYLE = `:root{color-scheme:light dark;--bg:#f4f5f6;--card:#fff;--ink:#17191d;--muted:#5b616a;--line:#cfd3d8;--mint:#3ddbb4;--on:#04261f;--err:#b3261e}
@media(prefers-color-scheme:dark){:root{--bg:#0b0c0e;--card:#17191d;--ink:#f4f5f6;--muted:#a3a8b0;--line:#363b42;--err:#ffb4ab}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:var(--bg);color:var(--ink);font:16px/1.5 system-ui,sans-serif}
main{width:100%;max-width:400px;background:var(--card);border-radius:20px;padding:28px}h1{font-size:24px;margin:0 0 8px}p{margin:0 0 16px;color:var(--muted)}strong{color:var(--ink)}
.note{color:var(--ink)}.error{color:var(--err);font-weight:600}label{display:block;font-weight:600;font-size:14px;margin-bottom:14px}
input:not([type=hidden]){display:block;width:100%;margin-top:6px;padding:12px;font:inherit;color:inherit;background:var(--bg);border:1px solid var(--line);border-radius:12px}
button{width:100%;padding:13px;border:0;border-radius:12px;font:600 16px system-ui,sans-serif;background:var(--mint);color:var(--on);cursor:pointer}.switch{margin:16px 0 0;text-align:center}a{color:inherit;font-weight:600}small{display:block;margin-top:4px;font-weight:400;color:var(--muted)}.quiet{margin-top:8px;background:none;color:var(--muted)}
:focus-visible{outline:3px solid var(--mint);outline-offset:2px}`

function sendPage(res: Response, status: number, body: string) {
  noStore(res)
  res.set({
    // No form-action: browsers apply it to every redirect after the form, and Claude's callback may go on
    // to open its own app. The page runs no script and escapes all input.
    'Content-Security-Policy': `default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`,
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
  })
  res
    .status(status)
    .type('html')
    .send(
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Connect SafeSpend</title><style>${STYLE}</style></head><body><main>${body}</main></body></html>`,
    )
}
