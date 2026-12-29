import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/atoms/button'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { apiErrorMessage } from '@/shared/services/api/client'
import { meApi } from '@/shared/services/api/endpoints'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { toast } from '@/shared/stores/useToastStore'
import { PasswordField } from './PasswordField'

function DeleteAccountForm() {
  const email = useAuthStore((s) => s.user?.email)
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [deleting, setDeleting] = useState(false)
  const navigate = useNavigate()

  const remove = async (e: FormEvent) => {
    e.preventDefault()
    setDeleting(true)
    setError('')
    try {
      await meApi.deleteAccount(password)
    } catch (err) {
      setError(apiErrorMessage(err))
      setDeleting(false)
      return
    }
    // The account is gone, so nothing of it stays on this device either.
    useDataStore.getState().resetAll()
    useSettingsStore.getState().forgetAccount()
    useSettingsStore.setState({ categoryBudgets: {} })
    useAuthStore.getState().clearLastUserId()
    useAuthStore.getState().logout()
    toast('Your account and its data are deleted', 'success')
    navigate('/welcome', { replace: true })
  }

  return (
    <form onSubmit={(e) => void remove(e)} className="space-y-5 pt-2">
      <p className="text-[14px] leading-relaxed text-muted-foreground">
        This deletes <span className="font-semibold text-foreground">{email}</span> with every expense, budget and
        category, on all devices, and disconnects Claude. It can't be undone. To keep a copy, export your data first.
      </p>
      <input type="hidden" name="username" autoComplete="username" value={email ?? ''} readOnly />
      <PasswordField id="delete-password" label="Your password" autoComplete="current-password" value={password} onChange={setPassword} />
      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" variant="destructive" size="lg" className="h-12 w-full" disabled={deleting || !password}>
        {deleting ? 'Deleting…' : 'Delete account and data'}
      </Button>
    </form>
  )
}

export function DeleteAccountSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Delete account">{open && <DeleteAccountForm />}</SheetContent>
    </Sheet>
  )
}
