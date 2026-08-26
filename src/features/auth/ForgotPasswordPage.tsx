import { zodResolver } from '@hookform/resolvers/zod'
import { MailCheck } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { Link, useLocation } from 'react-router-dom'
import { z } from 'zod'
import { EmptyState } from '@/components/shared/EmptyState'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiErrorMessage } from '@/services/api/client'
import { authApi } from '@/services/api/endpoints'
import { toast } from '@/stores/useToastStore'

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
        description="If that email is registered, a reset link is on its way. It expires in 1 hour."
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
      <h1 className="text-[26px] font-bold tracking-tight">Forgot password</h1>
      <p className="mt-1 text-[14px] text-muted-foreground">
        We'll email you a link to reset it.
      </p>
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
          {form.formState.errors.email && (
            <p className="mt-1 text-[12px] text-destructive">
              {form.formState.errors.email.message}
            </p>
          )}
        </div>
        <Button type="submit" size="lg" className="w-full" disabled={loading}>
          {loading ? 'Sending…' : 'Send reset link'}
        </Button>
      </form>
      <p className="mt-6 text-center text-[13px] text-muted-foreground">
        <Link to="/login" className="font-semibold text-primary">
          Back to login
        </Link>
      </p>
    </div>
  )
}
