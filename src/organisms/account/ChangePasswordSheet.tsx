import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/atoms/button'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { apiErrorMessage } from '@/shared/services/api/client'
import { meApi } from '@/shared/services/api/endpoints'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { toast } from '@/shared/stores/useToastStore'
import { PasswordField } from './PasswordField'

interface AccountSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function ChangePasswordForm({ onDone }: { onDone: () => void }) {
  const email = useAuthStore((s) => s.user?.email)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  const save = async (e: FormEvent) => {
    e.preventDefault()
    if (next.length < 8) {
      setError('Use at least 8 characters for the new password')
      return
    }
    setSaving(true)
    setError('')
    try {
      await meApi.changePassword(current, next)
      toast('Password changed. Other devices and Claude are signed out', 'success')
      onDone()
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={(e) => void save(e)} className="space-y-5 pt-2">
      <input type="hidden" name="username" autoComplete="username" value={email ?? ''} readOnly />
      <PasswordField id="current-password" label="Current password" autoComplete="current-password" value={current} onChange={setCurrent} />
      <PasswordField
        id="new-password"
        label="New password"
        autoComplete="new-password"
        placeholder="At least 8 characters"
        value={next}
        onChange={setNext}
      />
      {error && (
        <p role="alert" className="text-[13px] text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="h-12 w-full" disabled={saving || !current || !next}>
        {saving ? 'Saving…' : 'Change password'}
      </Button>
      <p className="text-center text-[13px] text-muted-foreground">
        <Link to="/forgot-password" state={{ email }} className="font-semibold text-primary">
          Forgot your current password?
        </Link>
      </p>
    </form>
  )
}

export function ChangePasswordSheet({ open, onOpenChange }: AccountSheetProps) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Change password">{open && <ChangePasswordForm onDone={() => onOpenChange(false)} />}</SheetContent>
    </Sheet>
  )
}
