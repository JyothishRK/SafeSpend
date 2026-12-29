import cookieParser from 'cookie-parser'
import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { env } from './env.js'
import { HttpError } from './lib/errors.js'
import { ICON_ICO, ICON_PNG, ICON_SVG } from './lib/icon.js'
import { MAINTENANCE_MESSAGE, RETRY_AFTER } from './lib/maintenance.js'
import { PAGES, readOwner, readStyles, renderPage } from './lib/pages.js'
import { errorHandler } from './middleware/errorHandler.js'
import * as limits from './middleware/limits.js'
import { authRouter } from './routes/auth.js'
import { budgetRouter } from './routes/budget.js'
import { categoriesRouter } from './routes/categories.js'
import { expensesRouter } from './routes/expenses.js'
import { exportRouter } from './routes/export.js'
import { analyticsRouter, dashboardRouter } from './routes/insights.js'
import { mcpRouter } from './routes/mcp.js'
import { meRouter } from './routes/me.js'
import { oauthRouter } from './routes/oauth.js'
import { recurringRouter } from './routes/recurring.js'
import { syncRouter } from './routes/sync.js'

export function createApp() {
  const app = express()
  app.disable('x-powered-by')
  app.use(helmet())
  // maxAge lets the browser reuse a preflight answer instead of asking again for every request. Chrome caps it at 2 hours.
  app.use(cors({ origin: env.corsOrigin, credentials: true, maxAge: 86400 }))
  // Only a guest's snapshot and an offline outbox can be sizable.
  const smallBody = express.json({ limit: '100kb' })
  const largeBody = express.json({ limit: '2mb' })
  // Private answers: no browser, proxy or service worker keeps them.
  app.use(['/api/v1', '/mcp'], (_req, res, next) => {
    res.set('Cache-Control', 'no-store')
    next()
  })
  app.use('/api/v1', limits.api)
  // A 503 makes every version of the app keep its session and its unsaved changes, and try again later.
  // After the rate limiter, not before: an outage is not a reason to let one client send requests unchecked.
  if (env.maintenance) {
    app.use('/api/v1', (_req, res) => {
      res.set('Retry-After', RETRY_AFTER)
      throw new HttpError('UNAVAILABLE', MAINTENANCE_MESSAGE)
    })
  }
  app.use((req, res, next) =>
    (/^\/api\/v1\/(auth\/guest\/upgrade|expenses\/batch)\/?$/i.test(req.path) ? largeBody : smallBody)(req, res, next),
  )
  app.use(cookieParser())

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', time: new Date().toISOString() })
  })

  // Clients such as Claude look for a connector's icon at its own address.
  const icon = (type: string, data: string | Buffer) => (_req: express.Request, res: express.Response) => {
    res.set({ 'Cache-Control': 'public, max-age=86400', 'Cross-Origin-Resource-Policy': 'cross-origin' }).type(type).send(data)
  }
  app.get('/favicon.svg', icon('image/svg+xml', ICON_SVG))
  app.get('/favicon.ico', icon('image/x-icon', ICON_ICO))
  app.get(['/icon.png', '/apple-touch-icon.png'], icon('image/png', ICON_PNG))

  // Documentation and policies, at the connector's own address.
  const owner = readOwner()
  const publicPage = (type: string, body: string) => (_req: express.Request, res: express.Response) => {
    res.set('Cache-Control', 'public, max-age=300').type(type).send(body)
  }
  app.get('/', (_req, res) => res.redirect('/connect.html'))
  app.get('/pages.css', publicPage('css', readStyles()))
  for (const name of PAGES) app.get(`/${name}.html`, publicPage('html', renderPage(name, owner, env.publicUrl)))

  const v1 = express.Router()
  v1.use('/auth', authRouter)
  v1.use('/me', meRouter)
  v1.use('/expenses', expensesRouter)
  v1.use('/categories', categoriesRouter)
  v1.use('/budget', budgetRouter)
  v1.use('/dashboard', dashboardRouter)
  v1.use('/analytics', analyticsRouter)
  v1.use('/sync', syncRouter)
  v1.use('/export', exportRouter)
  v1.use('/recurring', recurringRouter)
  app.use('/api/v1', v1)

  // Claude connector: OAuth sign-in plus the MCP endpoint (docs/04-MCP-CONNECTOR.md)
  app.use(oauthRouter)
  app.use('/mcp', mcpRouter)

  app.use((_req, res) => {
    res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route not found' } })
  })
  app.use(errorHandler)
  return app
}
