import webpush from 'web-push'
import { env } from '../env.js'
import { isPushEndpoint } from './pushSubscription.js'

let configured = false

export function initPush() {
  if (!env.vapidPublicKey || !env.vapidPrivateKey) {
    console.log('[push] VAPID keys not set — push notifications disabled')
    return
  }
  webpush.setVapidDetails(env.vapidSubject, env.vapidPublicKey, env.vapidPrivateKey)
  configured = true
}

export function isPushEnabled() {
  return configured
}

export async function sendPush(
  subscriptionJson: string,
  payload: { title: string; body: string; url?: string },
) {
  if (!configured) return false
  try {
    const sub = JSON.parse(subscriptionJson) as webpush.PushSubscription
    if (!isPushEndpoint(sub.endpoint)) return false // saved before addresses were checked
    await webpush.sendNotification(
      sub,
      JSON.stringify({ title: payload.title, body: payload.body, url: payload.url ?? '/' }),
      { timeout: 5000 },
    )
    return true
  } catch (err) {
    console.warn('[push] delivery failed:', err instanceof Error ? err.message : err)
    return false
  }
}
