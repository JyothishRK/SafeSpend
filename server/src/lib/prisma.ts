import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from '@prisma/client'
import { env } from '../env.js'
import { databaseConfig } from './database.js'

if (!env.databaseUrl) throw new Error('Missing required env var DATABASE_URL')
const { pool, schema } = databaseConfig(env.databaseUrl)

/** Amounts are 64-bit in the database. Prisma hands those over as bigint, which JSON cannot hold. */
const amounts = {
  amount: { needs: { amount: true }, compute: (row: { amount: bigint }) => Number(row.amount) },
  /** For the app. Left out of answers when there is no third decimal, as before there was one. */
  thousandths: {
    needs: { amount: true, mils: true },
    compute: (row: { amount: bigint; mils: number }) => (row.mils ? Number(row.amount) * 10 + row.mils : undefined),
  },
} as const

export const prisma = new PrismaClient({
  adapter: new PrismaPg(pool, { schema, onPoolError: (err) => console.error('[database]', err.message) }),
}).$extends({
  result: { expense: amounts, budget: amounts, recurringRule: amounts },
})

/** `prisma`, or the client inside one of its transactions. */
export type Db = Omit<typeof prisma, '$extends' | '$transaction' | '$connect' | '$disconnect' | '$on' | '$use'>
