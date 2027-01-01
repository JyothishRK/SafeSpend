import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { z } from '@/shared/lib/zod'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { apiErrorMessage } from '@/shared/services/api/client'
import { authApi } from '@/shared/services/api/endpoints'
import { resumePush } from '@/pages/profile/services/subscribe'
import { prepareForAccount } from '@/shared/services/sync/identity'
import { syncWithServer } from '@/shared/services/sync/outbox'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { toast } from '@/shared/stores/useToastStore'

const schema = z.object({
  email: z.string().email('Enter a valid email'),
  password: z.string().min(1, 'Enter your password'),
})

type FormValues = z.infer<typeof schema>

export default function LoginPage() {
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { email: '', password: '' },
  })

  const onSubmit = async (v: FormValues) => {
    setLoading(true)
    try {
      const { user, accessToken, refreshToken } = await authApi.login(v)
      // Clear any ledger belonging to someone else *before* the session
      // attaches, so the drain can't upload it into this account.
      const prepared = prepareForAccount(user.id, (n) =>
        window.confirm(
          `You have ${n} unsynced ${n === 1 ? 'entry' : 'entries'} on this device. Logging in will discard ${
            n === 1 ? 'it' : 'them'
          }. Continue?`,
        ),
      )
      if (prepared === 'cancelled') {
        setLoading(false)
        return
      }
      useSettingsStore.getState().adoptCurrency(user.currency)
      useAuthStore.getState().setSession(user, accessToken, refreshToken)
      void syncWithServer()
      void resumePush(user.id)
      toast(`Welcome back, ${user.name.split(' ')[0]}!`, 'success')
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
      <h1 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.03em]">Welcome back</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">Log in to sync across devices.</p>

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-10 space-y-5">
        <div>
          <Label htmlFor="email" className="text-[11px] tracking-[0.08em] uppercase">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            placeholder="you@example.com"
            className="mt-2 h-12"
            {...form.register('email')}
          />
          {err.email && <p className="mt-1 text-[12px] text-destructive">{err.email.message}</p>}
        </div>
        <div>
          <div className="flex items-center justify-between">
            <Label htmlFor="password" className="text-[11px] tracking-[0.08em] uppercase">Password</Label>
            <Link to="/forgot-password" className="text-[12px] font-medium text-primary">
              Forgot password?
            </Link>
          </div>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            className="mt-2 h-12"
            {...form.register('password')}
          />
          {err.password && (
            <p className="mt-1 text-[12px] text-destructive">{err.password.message}</p>
          )}
        </div>
        <Button type="submit" size="lg" className="mt-1 h-12 w-full" disabled={loading}>
          {loading ? 'Logging in…' : 'Log in'}
        </Button>
      </form>

      <p className="mt-8 text-center text-[13px] text-muted-foreground">
        New here?{' '}
        <Link to="/register" className="font-semibold text-primary">
          Create an account
        </Link>
      </p>
      <p className="mt-2 text-center text-[13px] text-muted-foreground">
        or{' '}
        <Link to="/welcome" className="font-semibold text-primary">
          start without an account
        </Link>
      </p>
    </div>
  )
}
