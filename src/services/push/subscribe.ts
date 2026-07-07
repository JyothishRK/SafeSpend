/**
 * Web Push subscription — registers with the browser and saves to the API.
 */
import { isApiEnabled, api } from '@/services/api/client'
import { meApi } from '@/services/api/endpoints'
import { useSettingsStore } from '@/stores/useSettingsStore'

function urlBase64ToUint8Array(base64: string) {
  const padding = '='.repeat((4 - (base64.length % 4)) % 4)
  const base64Safe = (base64 + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64Safe)
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)))
}

export async function subscribeToPush(): Promise<boolean> {
  if (!isApiEnabled || !('serviceWorker' in navigator) || !('PushManager' in window)) {
    return false
  }
  try {
    const perm = await Notification.requestPermission()
    if (perm !== 'granted') return false

    const { data } = await api.get<{ data: { publicKey: string } }>(
      '/me/notifications/vapid-public-key',
    )
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(data.data.publicKey),
    })

    const prefs = useSettingsStore.getState().notifications
    await meApi.updateNotifications({ ...prefs, pushSubscription: sub.toJSON() })
    return true
  } catch {
    return false
  }
}

export async function unsubscribeFromPush(): Promise<void> {
  if (!('serviceWorker' in navigator)) return
  try {
    const reg = await navigator.serviceWorker.ready
    const sub = await reg.pushManager.getSubscription()
    await sub?.unsubscribe()
    const prefs = useSettingsStore.getState().notifications
    if (isApiEnabled) {
      await meApi.updateNotifications({ ...prefs, pushSubscription: undefined })
    }
  } catch {
    /* best effort */
  }
}
