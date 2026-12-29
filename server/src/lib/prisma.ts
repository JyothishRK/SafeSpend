import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import { env } from '../env.js'
import { databaseConfig } from './database.js'

if (!env.databaseUrl) throw new Error('Missing required env var DATABASE_URL')
const { pool, schema } = databaseConfig(env.databaseUrl)

export const prisma = new PrismaClient({
  adapter: new PrismaPg(pool, { schema, onPoolError: (err) => console.error('[database]', err.message) }),
})
