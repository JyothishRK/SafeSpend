import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { z } from 'zod'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { apiErrorMessage } from '@/shared/services/api/client'
import { authApi } from '@/shared/services/api/endpoints'
import { prepareForAccount } from '@/shared/services/sync/identity'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { toast } from '@/shared/stores/useToastStore'

const schema = z
  .object({
    name: z.string().trim().min(2, 'Enter your name'),
    email: z.string().email('Enter a valid email'),
    password: z.string().min(8, 'At least 8 characters'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Passwords don't match",
    path: ['confirm'],
  })

type FormValues = z.infer<typeof schema>

export default function RegisterPage() {
  const [loading, setLoading] = useState(false)
  const wasGuest = useAuthStore((s) => s.mode === 'guest')
  const navigate = useNavigate()
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', email: '', password: '', confirm: '' },
  })

  const onSubmit = async (v: FormValues) => {
    setLoading(true)
    try {
      const input = { name: v.name.trim(), email: v.email, password: v.password }
      // Guests upgrade in place — their on-device data is imported server-side
      const data = useDataStore.getState()
      const { user, accessToken, refreshToken } = wasGuest
        ? await authApi.upgradeGuest({
            ...input,
            snapshot: {
              expenses: data.expenses,
              categories: data.categories,
              budgets: Object.values(data.budgets),
              recurringRules: data.recurringRules,
            },
          })
        : await authApi.register(input)
      // An upgrade keeps the local ledger (the server just imported it);
      // a plain register binds this device to the new account.
      prepareForAccount(user.id, { guestUpgrade: wasGuest })
      // Guest data was bulk-imported — skip replaying the accumulated outbox.
      if (wasGuest) useDataStore.getState().flushOutbox()
      useAuthStore.getState().setSession(user, accessToken, refreshToken)
      toast('Account created — welcome!', 'success')
      navigate('/', { replace: true })
    } catch (err) {
      toast(apiErrorMessage(err), 'error')
    } finally {
      setLoading(false)
    }
  }

  const err = form.formState.errors

  return (
    <div className="animate-fade-in">
      <h1 className="text-[26px] font-bold tracking-tight">Create your account</h1>
      <p className="mt-1 text-[14px] text-muted-foreground">
        {wasGuest ? 'Your guest data comes with you.' : 'Free forever. Sync across devices.'}
      </p>

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-8 space-y-4">
        <div>
          <Label htmlFor="name">Name</Label>
          <Input id="name" autoComplete="name" placeholder="Your name" className="mt-1.5" {...form.register('name')} />
          {err.name && <p className="mt-1 text-[12px] text-destructive">{err.name.message}</p>}
        </div>
        <div>
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            className="mt-1.5"
            {...form.register('email')}
          />
          {err.email && <p className="mt-1 text-[12px] text-destructive">{err.email.message}</p>}
        </div>
        <div>
          <Label htmlFor="password">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            className="mt-1.5"
            {...form.register('password')}
          />
          {err.password && (
            <p className="mt-1 text-[12px] text-destructive">{err.password.message}</p>
          )}
        </div>
        <div>
          <Label htmlFor="confirm">Confirm password</Label>
          <Input
            id="confirm"
            type="password"
            autoComplete="new-password"
            placeholder="Repeat password"
            className="mt-1.5"
            {...form.register('confirm')}
          />
          {err.confirm && <p className="mt-1 text-[12px] text-destructive">{err.confirm.message}</p>}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? 'Creating account…' : 'Create account'}
        </Button>
      </form>

      <p className="mt-6 text-center text-[13px] text-muted-foreground">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-primary">
          Log in
        </Link>
      </p>
    </div>
  )
}
