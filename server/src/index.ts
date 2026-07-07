import { createApp } from './app.js'
import { env } from './env.js'
import { startNotificationJobs } from './jobs/notifications.js'
import { startRecurringJob } from './jobs/recurring.js'
import { initPush } from './lib/push.js'

const app = createApp()
initPush()
startRecurringJob()
startNotificationJobs()

app.listen(env.port, () => {
  console.log(`SafeSpend API listening on http://localhost:${env.port} (${env.nodeEnv})`)
})
