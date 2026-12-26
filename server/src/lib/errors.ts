import type { Response } from 'express'

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'RATE_LIMITED'
  | 'NOT_IMPLEMENTED'
  | 'UNAVAILABLE'
  | 'INTERNAL'

const statusByCode: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  NOT_IMPLEMENTED: 501,
  UNAVAILABLE: 503,
  INTERNAL: 500,
}

export class HttpError extends Error {
  constructor(
    public code: ErrorCode,
    message: string,
    public details?: { field: string; message: string }[],
  ) {
    super(message)
  }
  get status() {
    return statusByCode[this.code]
  }
}

/** Success envelope: { data, meta? } */
export function ok(res: Response, data: unknown, status = 200, meta?: unknown) {
  res.status(status).json(meta === undefined ? { data } : { data, meta })
}
