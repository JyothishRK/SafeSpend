/**
 * Account-scoped device storage.
 *
 * `safespend-data` is a single unnamespaced store, so attaching a session for a
 * *different* account has to clear it first — otherwise one person's expenses
 * would drain into another's ledger. Logging out never wipes: the data stays
 * bound to `lastUserId` so the same user keeps their device data (and any
 * undrained outbox) when they come back.
 */
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'

/**
 * Start as a guest on a device where an account was signed in before: that ledger is not the guest's to
 * see, so it goes. Entries the account had not saved yet would be lost, so `confirmLoss` is asked first.
 * Returns false when it said no.
 */
export function startAsGuest(confirmLoss: (unsaved: number) => boolean): boolean {
  const { lastUserId, clearLastUserId, continueAsGuest } = useAuthStore.getState()
  if (lastUserId) {
    const unsaved = useDataStore.getState().outbox.length
    if (unsaved > 0 && !confirmLoss(unsaved)) return false
    useDataStore.getState().resetAll()
    useSettingsStore.getState().forgetAccount()
    clearLastUserId()
  }
  continueAsGuest()
  return true
}

/** Whether `prepareForAccount` wiped the ledger, kept it, or the caller cancelled the attach. */
export type PrepareForAccountResult = 'wiped' | 'kept' | 'cancelled'

/** The question for `startAsGuest`, asked the same way wherever a guest can start. */
export const confirmUnsavedLoss = (unsaved: number) =>
  window.confirm(
    `${unsaved} ${unsaved === 1 ? 'change' : 'changes'} from the last account on this device were not saved online yet. Continue as a guest and delete them?`,
  )

/**
 * Call immediately *before* `setSession`. The wipe this performs is the same
 * one `startAsGuest` asks about first — unsynced local data is just as lost
 * either way, so `confirmLoss` is asked here too before anything is cleared.
 * Returns 'cancelled' (nothing changed, including `lastUserId`) when the
 * caller said no; the caller must not proceed to `setSession` in that case.
 *
 * @param opts.guestUpgrade The guest's data was just imported server-side, so
 * it belongs to this account already — keeping it avoids a pointless round-trip.
 */
export function prepareForAccount(
  userId: string,
  confirmLoss: (unsaved: number) => boolean,
  opts?: { guestUpgrade?: boolean },
): PrepareForAccountResult {
  const { lastUserId, bindLastUserId } = useAuthStore.getState()
  const keepLocal = opts?.guestUpgrade === true || lastUserId === userId

  // resetAll() also clears lastSyncAt, so the next sync pulls the full ledger.
  if (!keepLocal) {
    const unsaved = useDataStore.getState().outbox.length
    if (unsaved > 0 && !confirmLoss(unsaved)) return 'cancelled'
    useDataStore.getState().resetAll()
    useSettingsStore.getState().forgetAccount()
  }
  bindLastUserId(userId)
  return keepLocal ? 'kept' : 'wiped'
}
