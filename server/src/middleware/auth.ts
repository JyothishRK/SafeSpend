import type { NextFunction, Request, Response } from 'express'
import { HttpError } from '../lib/errors.js'
import { verifyAccessToken } from '../lib/tokens.js'

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId: string
    }
  }
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) {
    throw new HttpError('UNAUTHORIZED', 'Missing access token')
  }
  try {
    req.userId = verifyAccessToken(header.slice(7)).sub
  } catch {
    throw new HttpError('UNAUTHORIZED', 'Invalid or expired access token')
  }
  next()
}
