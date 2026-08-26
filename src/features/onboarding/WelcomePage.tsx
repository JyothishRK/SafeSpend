import { CalendarCheck2, CloudOff, Sparkles } from 'lucide-react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Button } from '@/components/ui/button'
import { useAuthStore } from '@/stores/useAuthStore'

const points = [
  { icon: CalendarCheck2, text: 'One number every morning: what you can safely spend today' },
  { icon: CloudOff, text: 'Works fully offline — your data stays on your device' },
  { icon: Sparkles, text: 'Encouraging, not overwhelming. No spreadsheets.' },
]

export default function WelcomePage() {
  const mode = useAuthStore((s) => s.mode)
  const continueAsGuest = useAuthStore((s) => s.continueAsGuest)
  const navigate = useNavigate()

  if (mode !== 'anonymous') return <Navigate to="/" replace />

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pt-16 pb-10">
      <div className="flex-1">
        <img src="/favicon.svg" alt="" className="size-16 rounded-2xl shadow-soft" />
        <h1 className="mt-6 text-[32px] leading-tight font-bold tracking-[-0.03em]">
          Know what you can spend —{' '}
          <span className="bg-gradient-to-r from-teal-500 to-emerald-600 bg-clip-text text-transparent">
            every single day
          </span>
        </h1>
        <p className="mt-3 text-[15px] leading-relaxed text-muted-foreground">
          Set a monthly budget once. SafeSpend turns it into a fixed daily limit — stay under it
          and watch your savings grow, day after day.
        </p>
        <ul className="mt-8 space-y-4">
          {points.map((p, i) => (
            <li key={i} className="flex items-center gap-3.5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
                <p.icon className="size-5" />
              </span>
              <span className="text-[14px] leading-snug">{p.text}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3 pt-8">
        <Button
          size="lg"
          className="w-full"
          onClick={() => {
            continueAsGuest()
            navigate('/setup')
          }}
        >
          Continue as guest
        </Button>
        <p className="text-center text-[12px] text-muted-foreground">
          Guest data stays on this device only — no backup, no password, no sync across devices.
        </p>
        <p className="text-center text-[13px] text-muted-foreground">
          Have an account?{' '}
          <Link to="/login" className="font-semibold text-primary">
            Log in
          </Link>{' '}
          ·{' '}
          <Link to="/register" className="font-semibold text-primary">
            Register
          </Link>
        </p>
      </div>
    </div>
  )
}
