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
import { syncWithServer } from '@/shared/services/sync/outbox'
import { useAuthStore } from '@/shared/stores/useAuthStore'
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
      prepareForAccount(user.id)
      useAuthStore.getState().setSession(user, accessToken, refreshToken)
      void syncWithServer()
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
      <h1 className="text-[26px] font-bold tracking-tight">Welcome back</h1>
      <p className="mt-1 text-[14px] text-muted-foreground">Log in to sync across devices.</p>

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-8 space-y-4">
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
          <div className="flex items-center justify-between">
            <Label htmlFor="password">Password</Label>
            <Link to="/forgot-password" className="text-[12px] font-medium text-primary">
              Forgot password?
            </Link>
          </div>
          <Input
            id="password"
            type="password"
            autoComplete="current-password"
            placeholder="••••••••"
            className="mt-1.5"
            {...form.register('password')}
          />
          {err.password && (
            <p className="mt-1 text-[12px] text-destructive">{err.password.message}</p>
          )}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? 'Logging in…' : 'Log in'}
        </Button>
      </form>

      <p className="mt-6 text-center text-[13px] text-muted-foreground">
        New here?{' '}
        <Link to="/register" className="font-semibold text-primary">
          Create an account
        </Link>
      </p>
      <p className="mt-2 text-center text-[13px] text-muted-foreground">
        or{' '}
        <Link to="/welcome" className="font-semibold text-primary">
          continue as guest
        </Link>
      </p>
    </div>
  )
}
