import { zodResolver } from '@hookform/resolvers/zod'
import { MailCheck } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation } from 'react-router-dom'
import { z } from '@/shared/lib/zod'
import { EmptyState } from '@/molecules/EmptyState'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { apiErrorMessage } from '@/shared/services/api/client'
import { authApi } from '@/shared/services/api/endpoints'
import { toast } from '@/shared/stores/useToastStore'

const schema = z.object({ email: z.string().email('Enter a valid email') })
type FormValues = z.infer<typeof schema>

export default function ForgotPasswordPage() {
  const location = useLocation()
  const prefillEmail = (location.state as { email?: string } | null)?.email ?? ''
  const [loading, setLoading] = useState(false)
  const [sent, setSent] = useState(false)
  const form = useForm<FormValues>({ resolver: zodResolver(schema), defaultValues: { email: prefillEmail } })

  const onSubmit = async (v: FormValues) => {
    setLoading(true)
    try {
      await authApi.forgotPassword(v.email)
      setSent(true)
    } catch (err) {
      toast(apiErrorMessage(err), 'error')
    } finally {
      setLoading(false)
    }
  }

  if (sent) {
    return (
      <EmptyState
        icon={MailCheck}
        title="Check your inbox"
        description="If that email is registered, a reset link from SafeSpend is on its way. It can take a few minutes, so check your spam folder too. The link expires in 1 hour."
        action={
          <Link to="/login">
            <Button variant="secondary">Back to login</Button>
          </Link>
        }
      />
    )
  }

  return (
    <div className="animate-fade-in">
      <h1 className="text-[34px] leading-[1.1] font-semibold tracking-[-0.03em]">Forgot password</h1>
      <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
        We'll email you a link to reset it.
      </p>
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
          {form.formState.errors.email && (
            <p className="mt-1 text-[12px] text-destructive">
              {form.formState.errors.email.message}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" className="mt-1 h-12 w-full" disabled={loading}>
          {loading ? 'Sending…' : 'Send reset link'}
        </Button>
      </form>
      <p className="mt-8 text-center text-[13px] text-muted-foreground">
        <Link to="/login" className="font-semibold text-primary">
          Back to login
        </Link>
      </p>
    </div>
  )
}
