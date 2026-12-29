import { describe, expect, it } from 'vitest'
import { X509Certificate } from 'node:crypto'
import { rootCertificates } from 'node:tls'
import { inspect } from 'node:util'
import { databaseConfig } from './database.js'
import { SUPABASE_CA } from './supabaseCa.js'

describe('databaseConfig', () => {
  it('reads the pooler address and leaves out what only Prisma knows', () => {
    const { pool, schema } = databaseConfig(
      'postgresql://postgres.ref:p%40ss%2Fw@aws-0-x.pooler.supabase.com:6543/postgres?pgbouncer=true&connection_limit=1',
    )
    expect(pool).toMatchObject({ host: 'aws-0-x.pooler.supabase.com', port: 6543, user: 'postgres.ref', password: 'p@ss/w', database: 'postgres', max: 10 })
    expect(schema).toBeUndefined()
  })

  it('trusts Supabase and the usual authorities, and nobody else', () => {
    const { ssl } = databaseConfig('postgresql://u:p@db.example.com/x').pool
    expect(ssl).toEqual({ ca: [...rootCertificates, SUPABASE_CA] }) // Node checks the name and signature unless told not to
    const ca = new X509Certificate(SUPABASE_CA)
    expect(ca.ca && ca.verify(ca.publicKey)).toBe(true)
    expect(ca.fingerprint256.replaceAll(':', '')).toMatch(/^807025AD50D4ED21/)
  })

  it('encrypts every connection that leaves the machine', () => {
    expect(databaseConfig('postgresql://u:p@db.example.com/x').pool.ssl).toBeTruthy()
    expect(databaseConfig('postgresql://u:p@db.example.com/x?sslmode=disable').pool.ssl).toBeTruthy()
    expect(databaseConfig('postgresql://u:p@localhost:5432/x').pool.ssl).toBeUndefined()
  })

  it('takes a lone % as it is, and never shows a broken address', () => {
    expect(databaseConfig('postgresql://u:100%@localhost/x').pool.password).toBe('100%')
    let error: unknown
    try {
      databaseConfig('postgresql://u:SECRET/pw@localhost:5432/x')
    } catch (err) {
      error = err
    }
    expect(error).toBeInstanceOf(Error)
    expect(inspect(error)).not.toContain('SECRET')
  })

  it('keeps the schema', () => {
    expect(databaseConfig('postgresql://u:p@localhost/x?schema=app').schema).toBe('app')
  })
})
