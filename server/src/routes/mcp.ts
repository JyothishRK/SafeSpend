/**
 * MCP endpoint (Streamable HTTP, stateless): one server and transport for each request, so
 * nothing is kept between calls and a restart loses nothing. The tools are in src/mcp/server.ts.
 */
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { Router, type NextFunction, type Request, type Response } from 'express'
import { env } from '../env.js'
import { isSessionLive } from '../lib/sessions.js'
import { verifyMcpToken } from '../lib/tokens.js'
import { buildServer } from '../mcp/server.js'
import * as limits from '../middleware/limits.js'
import { MCP_URL, RESOURCE_METADATA_URL } from './oauth.js'

async function requireMcpAuth(req: Request, res: Response, next: NextFunction) {
  const header = req.headers.authorization
  // Every answer is the maintenance message, so the token's validity is not checked: an expired one would
  // send Claude to renew it, which fails now. A Bearer header of the right shape is still required, so a
  // client that was never signed in gets the usual 401, not a free answer.
  if (env.maintenance && header?.startsWith('Bearer ') && header.length > 7) {
    req.userId = ''
    next()
    return
  }
  let token: ReturnType<typeof verifyMcpToken> | null = null
  try {
    if (header?.startsWith('Bearer ')) token = verifyMcpToken(header.slice(7), MCP_URL)
  } catch {
    // Expired or not ours.
  }
  // Outside the try: a database that is down is a server error, not a reason to sign in again.
  if (!token || (token.sid && !(await isSessionLive(token.sub, token.sid)))) {
    res
      .status(401)
      .set(
        'WWW-Authenticate',
        `Bearer ${header ? 'error="invalid_token", ' : ''}resource_metadata="${RESOURCE_METADATA_URL}", scope="expenses"`,
      )
      .json({ error: { code: 'UNAUTHORIZED', message: 'Sign in to SafeSpend first' } })
    return
  }
  req.userId = token.sub
  next()
}

export const mcpRouter = Router()
mcpRouter.use(limits.mcpUnauthenticated)

// In maintenance nobody is identified, and one limit would be shared by all.
const perUser = env.maintenance ? [] : [limits.mcpCalls]

mcpRouter.post('/', requireMcpAuth, ...perUser, async (req, res) => {
  const server = buildServer(req.userId)
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })
  res.on('close', () => {
    void transport.close()
    void server.close()
  })
  await server.connect(transport)
  await transport.handleRequest(req, res, req.body)
})

// Stateless: no event stream to open and no session to end. A sign-in is still asked for first.
mcpRouter.all('/', requireMcpAuth, (_req, res) => {
  res.status(405).set('Allow', 'POST').json({ jsonrpc: '2.0', error: { code: -32000, message: 'Method not allowed' }, id: null })
})
