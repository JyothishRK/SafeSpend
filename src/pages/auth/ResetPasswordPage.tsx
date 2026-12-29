import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { z } from '@/shared/lib/zod'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { apiErrorMessage } from '@/shared/services/api/client'
import { authApi } from '@/shared/services/api/endpoints'
import { toast } from '@/shared/stores/useToastStore'

const schema = z
  .object({
    password: z.string().min(8, 'At least 8 characters'),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, {
    message: "Passwords don't match",
    path: ['confirm'],
  })

type FormValues = z.infer<typeof schema>

export default function ResetPasswordPage() {
  const [params] = useSearchParams()
  const token = params.get('token') ?? ''
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()
  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { password: '', confirm: '' },
  })

  const onSubmit = async (v: FormValues) => {
    setLoading(true)
    try {
      await authApi.resetPassword(token, v.password)
      toast('Password updated — log in with your new password', 'success')
      navigate('/login', { replace: true })
    } catch (err) {
      toast(apiErrorMessage(err), 'error')
    } finally {
      setLoading(false)
    }
  }

  const err = form.formState.errors

  return (
    <div className="animate-fade-in">
      <h1 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.03em]">Set a new password</h1>
      {!token && (
        <p className="mt-4 rounded-xl bg-destructive/10 px-4 py-3 text-[13px] text-destructive">
          This link is missing its reset token. Request a new one from{' '}
          <Link to="/forgot-password" className="font-semibold underline">
            Forgot password
          </Link>
          .
        </p>
      )}
      <form onSubmit={form.handleSubmit(onSubmit)} className="mt-10 space-y-5">
        <div>
          <Label htmlFor="password" className="text-[11px] tracking-[0.08em] uppercase">New password</Label>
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
        <Button type="submit" size="lg" className="mt-1 h-12 w-full" disabled={loading || !token}>
          {loading ? 'Updating…' : 'Update password'}
        </Button>
      </form>
    </div>
  )
}
