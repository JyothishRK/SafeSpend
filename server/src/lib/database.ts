import { rootCertificates } from 'node:tls'
import type { PoolConfig } from 'pg'
import { SUPABASE_CA } from './supabaseCa.js'

/** A lone % is taken as it is, as Prisma's engine did. */
const decode = (text: string) => {
  try {
    return decodeURIComponent(text)
  } catch {
    return text
  }
}

const LOCAL = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * Settings for the `pg` driver from DATABASE_URL. Prisma's own engine needs `pgbouncer=true` behind
 * Supabase's transaction pooler, and then wraps each query in a transaction of its own: about five trips to
 * the database instead of one. This driver leaves no named prepared statements behind, so it needs neither.
 * Prisma's own parameters in the address (`pgbouncer`, `connection_limit`) are left out: pg does not know them.
 */
export function databaseConfig(url: string): { pool: PoolConfig; schema?: string } {
  let u: URL
  try {
    u = new URL(url)
  } catch {
    // Node's own error would print the address, and the password in it, to the logs.
    throw new Error('DATABASE_URL is not a valid address. Special characters in the password must be percent-encoded')
  }
  return {
    pool: {
      host: u.hostname.replace(/^\[|\]$/g, ''),
      port: Number(u.port || 5432),
      user: decode(u.username),
      password: decode(u.password),
      database: decode(u.pathname.slice(1)),
      // Always encrypted off this machine, and only with a server that proves its name. Supabase signs with its
      // own authority, which Node does not know.
      ssl: LOCAL.has(u.hostname) ? undefined : { ca: [...rootCertificates, SUPABASE_CA] },
      max: 10,
      connectionTimeoutMillis: 10_000,
      // A connection that died silently would otherwise hold its request forever.
      query_timeout: 30_000,
      // Opening a connection takes several trips, so a quiet minute should not close them all.
      idleTimeoutMillis: 5 * 60_000,
      keepAlive: true,
    },
    schema: u.searchParams.get('schema') ?? undefined,
  }
}
