import { useSyncExternalStore } from 'react'
import { isMaintenance, subscribeMaintenance } from '@/shared/services/maintenance'

/** True while SafeSpend is under maintenance. */
export function useMaintenance(): boolean {
  return useSyncExternalStore(subscribeMaintenance, isMaintenance, () => false)
}
