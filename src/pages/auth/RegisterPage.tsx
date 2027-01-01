import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate } from 'react-router-dom'
import { z } from '@/shared/lib/zod'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { apiErrorMessage } from '@/shared/services/api/client'
import { deviceTimeZone } from '@/constants/currencies'
import { FALLBACK_CATEGORY_ID } from '@/constants/categories'
import { authApi } from '@/shared/services/api/endpoints'
import { toWire } from '@/shared/lib/amount'
import { prepareForAccount } from '@/shared/services/sync/identity'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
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
      const input = { name: v.name.trim(), email: v.email, password: v.password, timeZone: deviceTimeZone() }
      // Guests upgrade in place — their on-device data is imported server-side
      const data = useDataStore.getState()
      // A rule can still point at a category the guest already deleted locally
      // (deleteCategory predates reassigning rules) — fall it back to "Others"
      // rather than letting the server drop it for pointing nowhere.
      const categoryIds = new Set(data.categories.map((c) => c.id))
      const recurringRules = data.recurringRules.map((r) =>
        categoryIds.has(r.categoryId) ? r : { ...r, categoryId: FALLBACK_CATEGORY_ID },
      )
      const { user, accessToken, refreshToken } = wasGuest
        ? await authApi.upgradeGuest({
            ...input,
            currency: useSettingsStore.getState().currency,
            snapshot: {
              expenses: data.expenses.map((e) => ({ ...e, ...toWire(e.amount) })),
              categories: data.categories,
              budgets: Object.values(data.budgets).map((b) => ({ ...b, ...toWire(b.amount) })),
              recurringRules: recurringRules.map((r) => ({ ...r, ...toWire(r.amount) })),
            },
          })
        : await authApi.register(input)
      // An upgrade keeps the local ledger (the server just imported it);
      // a plain register binds this device to the new account — if that
      // means discarding someone else's unsynced ledger, ask first.
      const prepared = prepareForAccount(
        user.id,
        (n) =>
          window.confirm(
            `You have ${n} unsynced ${n === 1 ? 'entry' : 'entries'} on this device. Creating this account will discard ${
              n === 1 ? 'it' : 'them'
            }. Continue?`,
          ),
        { guestUpgrade: wasGuest },
      )
      if (prepared === 'cancelled') {
        setLoading(false)
        return
      }
      useSettingsStore.getState().adoptCurrency(user.currency)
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
      <h1 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.03em]">Create your account</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
        {wasGuest ? 'Your guest data comes with you.' : 'Free forever. Sync across devices.'}
      </p>

      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-10 space-y-5">
        <div>
          <Label htmlFor="name" className="text-[11px] tracking-[0.08em] uppercase">Name</Label>
          <Input id="name" autoComplete="name" placeholder="Your name" className="mt-2 h-12" {...form.register('name')} />
          {err.name && <p className="mt-1 text-[12px] text-destructive">{err.name.message}</p>}
        </div>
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
          <Label htmlFor="password" className="text-[11px] tracking-[0.08em] uppercase">Password</Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            placeholder="At least 8 characters"
            className="mt-2 h-12"
            {...form.register('password')}
          />
          {err.password && (
            <p className="mt-1 text-[12px] text-destructive">{err.password.message}</p>
          )}
        </div>
        <div>
          <Label htmlFor="confirm" className="text-[11px] tracking-[0.08em] uppercase">Confirm password</Label>
          <Input
            id="confirm"
            type="password"
            autoComplete="new-password"
            placeholder="Repeat password"
            className="mt-2 h-12"
            {...form.register('confirm')}
          />
          {err.confirm && <p className="mt-1 text-[12px] text-destructive">{err.confirm.message}</p>}
        </div>
        <Button type="submit" size="lg" className="mt-1 h-12 w-full" disabled={loading}>
          {loading ? 'Creating account…' : 'Create account'}
        </Button>
      </form>

      <p className="mt-4 text-center text-[12px] leading-relaxed text-muted-foreground">
        By creating an account you agree to the{' '}
        <a href="/terms.html" className="underline">
          terms
        </a>{' '}
        and the{' '}
        <a href="/privacy.html" className="underline">
          privacy policy
        </a>
        .
      </p>

      <p className="mt-8 text-center text-[13px] text-muted-foreground">
        Already have an account?{' '}
        <Link to="/login" className="font-semibold text-primary">
          Log in
        </Link>
      </p>
    </div>
  )
}
