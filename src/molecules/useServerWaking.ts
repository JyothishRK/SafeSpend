import { useSyncExternalStore } from 'react'
import { subscribeServerWaking, getServerWakingSnapshot } from '@/shared/services/api/client'

/** True while a request has been pending long enough to suspect a cold boot. */
export function useServerWaking(): boolean {
  return useSyncExternalStore(subscribeServerWaking, getServerWakingSnapshot, () => false)
}
