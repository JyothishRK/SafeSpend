import type { NextFunction, Request, Response } from 'express'
import { ZodError } from 'zod'
import { env } from '../env.js'
import { HttpError } from '../lib/errors.js'

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof HttpError) {
    res.status(err.status).json({
      error: { code: err.code, message: err.message, details: err.details },
    })
    return
  }
  if (err instanceof ZodError) {
    res.status(400).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: err.issues[0]?.message ?? 'Invalid request',
        details: err.issues.slice(0, 20).map((i) => ({ field: i.path.join('.'), message: i.message })),
      },
    })
    return
  }
  // Body parsers report a bad request (malformed JSON, too large) with a 4xx status of their own.
  const status = (err as { status?: unknown } | null)?.status
  if (typeof status === 'number' && status >= 400 && status < 500) {
    res.status(status).json({ error: { code: 'VALIDATION_ERROR', message: 'The request could not be read' } })
    return
  }
  // The message only: never the request's body, which can hold a password.
  console.error('[error]', req.method, req.path, env.isProd && err instanceof Error ? `${err.name}: ${err.message.slice(0, 500)}` : err)
  res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong' } })
}
