import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import { env } from '../env.js'
import { databaseConfig } from './database.js'

if (!env.databaseUrl) throw new Error('Missing required env var DATABASE_URL')
const { pool, schema } = databaseConfig(env.databaseUrl)

/** Amounts are 64-bit in the database. Prisma hands those over as bigint, which JSON cannot hold. */
const amountAsNumber = { amount: { needs: { amount: true }, compute: (row: { amount: bigint }) => Number(row.amount) } } as const

export const prisma = new PrismaClient({
  adapter: new PrismaPg(pool, { schema, onPoolError: (err) => console.error('[database]', err.message) }),
}).$extends({
  result: { expense: amountAsNumber, budget: amountAsNumber, recurringRule: amountAsNumber },
})

/** `prisma`, or the client inside one of its transactions. */
export type Db = Omit<typeof prisma, '$extends' | '$transaction' | '$connect' | '$disconnect' | '$on' | '$use'>
