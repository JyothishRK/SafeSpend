/**
 * Web Push subscription — registers with the browser and saves to the API.
 */
import { isApiEnabled, api } from '@/shared/services/api/client'
import { meApi } from '@/shared/services/api/endpoints'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const base64Safe = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64Safe)
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}

export type SubscribeResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'denied' | 'server-error' | 'local-only' }

export async function subscribeToPush(): Promise<SubscribeResult> {
  if (!isApiEnabled || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return { ok: false, reason: 'unsupported' }
  }

  const perm = await Notification.requestPermission()
  if (perm !== 'granted') return { ok: false, reason: 'denied' }

  let sub: PushSubscription
  try {
    const { data } = await api.get<{ data: { publicKey: string } }>(
      '/me/notifications/vapid-public-key',
    )
    const reg = await navigator.serviceWorker.ready
    sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(data.data.publicKey),
    })
  } catch {
    return { ok: false, reason: 'server-error' }
  }

  try {
    const prefs = useSettingsStore.getState().notifications
    await meApi.updateNotifications({ ...prefs, pushSubscription: sub.toJSON() })
    return { ok: true }
  } catch {
    return { ok: false, reason: 'local-only' }
  }
}

/** Whether this browser currently holds an active Web Push subscription. */
export async function hasActivePushSubscription(): Promise<boolean> {
  if (!('serviceWorker' in navigator)) return false
  try {
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    return Boolean(sub)
  } catch {
    return false
  }
}

export type UnsubscribeResult =
  | { ok: true }
  | { ok: false; reason: 'unsupported' | 'local-only' }

export async function unsubscribeFromPush(): Promise<UnsubscribeResult> {
  if (!('serviceWorker' in navigator)) return { ok: false, reason: 'unsupported' }
  try {
    // Not `ready`, which never settles where no worker is registered.
    const reg = await navigator.serviceWorker.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    await sub?.unsubscribe()
  } catch {
    return { ok: false, reason: 'unsupported' }
  }

  try {
    const prefs = useSettingsStore.getState().notifications
    if (isApiEnabled) {
      await meApi.updateNotifications({ ...prefs, pushSubscription: null })
    }
    return { ok: true }
  } catch {
    return { ok: false, reason: 'local-only' }
  }
}

const PAUSED_KEY = 'safespend-push-paused'

/**
 * On logout this browser stops receiving. The account keeps its settings, because its alerts may go to
 * another device. The server drops an address once the push service says that it is gone.
 */
export async function pausePush(userId: string | undefined) {
  try {
    const reg = await navigator.serviceWorker?.getRegistration()
    const sub = await reg?.pushManager.getSubscription()
    if (!sub) return
    await sub.unsubscribe()
    if (userId) localStorage.setItem(PAUSED_KEY, userId)
  } catch {
    // Nothing to stop in this browser.
  }
}

/** When the same account logs in again, a browser that logout had silenced gets its alerts back. */
export async function resumePush(userId: string) {
  try {
    const paused = localStorage.getItem(PAUSED_KEY)
    localStorage.removeItem(PAUSED_KEY)
    if (paused !== userId || !useSettingsStore.getState().notifications.enabled) return
    if (Notification.permission === 'granted') await subscribeToPush()
  } catch {
    // The switch in Profile still works.
  }
}
