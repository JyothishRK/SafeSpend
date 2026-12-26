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
