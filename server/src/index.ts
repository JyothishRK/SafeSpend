import { createApp } from './app.js'
import { env } from './env.js'
import { startNotificationJobs } from './jobs/notifications.js'
import { startRecurringJob } from './jobs/recurring.js'
import { prisma } from './lib/prisma.js'
import { initPush } from './lib/push.js'

// A database that cannot prove its name ends the start here, so a deploy fails and the version before it goes on.
// Any other trouble may pass, and the server starts without waiting for it.
await prisma.$queryRaw`SELECT 1`.catch((err: unknown) => {
  const reason = err instanceof Error ? err.message.trim() : String(err)
  console.error('[database]', reason)
  if (/TLS|SSL|certificate/i.test(reason)) process.exit(1)
})

const app = createApp()
initPush()
startRecurringJob()
startNotificationJobs()

app.listen(env.port, () => {
  console.log(`SafeSpend API listening on http://localhost:${env.port} (${env.nodeEnv})`)
})
