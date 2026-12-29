import type { NextFunction, Request, Response } from 'express'
import { HttpError } from '../lib/errors.js'
import { isSessionLive } from '../lib/sessions.js'
import { verifyAccessToken, type AccessPayload } from '../lib/tokens.js'

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      userId: string
      /** Refresh-token family of the sign-in, when the token names one. */
      sessionId?: string
    }
  }
}

export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization
  if (!header?.startsWith('Bearer ')) {
    throw new HttpError('UNAUTHORIZED', 'Missing access token')
  }
  const invalid = () => new HttpError('UNAUTHORIZED', 'Invalid or expired access token')
  let payload: AccessPayload
  try {
    payload = verifyAccessToken(header.slice(7))
  } catch {
    throw invalid()
  }
  if (payload.sid && !(await isSessionLive(payload.sub, payload.sid))) throw invalid()
  req.userId = payload.sub
  req.sessionId = payload.sid
  next()
}
