import { CalendarCheck2, CloudOff, Sparkles } from 'lucide-react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import { Button } from '@/atoms/button'
import { startAsGuest } from '@/shared/services/sync/identity'
import { useAuthStore } from '@/shared/stores/useAuthStore'

const points = [
  { icon: CalendarCheck2, text: 'One number every morning: what you can safely spend today' },
  { icon: CloudOff, text: 'Works fully offline — your data stays on your device' },
  { icon: Sparkles, text: 'Encouraging, not overwhelming. No spreadsheets.' },
]

export default function WelcomePage() {
  const mode = useAuthStore((s) => s.mode)
  const navigate = useNavigate()

  if (mode !== 'anonymous') return <Navigate to="/" replace />

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col px-6 pt-16 pb-10">
      <div className="flex-1">
        <img src="/favicon.svg" alt="" className="size-12 rounded-xl" />
        <h1 className="mt-10 text-[40px] leading-[1.05] font-semibold tracking-[-0.035em]">
          Know what you can spend —{' '}
          <span className="text-primary">
            every single day
          </span>
        </h1>
        <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
          Set a monthly budget once. SafeSpend turns it into a fixed daily limit — stay under it
          and watch your savings grow, day after day.
        </p>
        <ul className="mt-10 border-t border-border">
          {points.map((p, i) => (
            <li key={i} className="flex items-center gap-4 border-b border-border py-4">
              <p.icon className="size-5 shrink-0 text-muted-foreground" />
              <span className="text-[14px] leading-snug">{p.text}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="space-y-3 pt-8">
        <Button
          size="lg"
          className="h-12 w-full"
          onClick={() => {
            const started = startAsGuest((n) =>
              window.confirm(
                `${n} ${n === 1 ? 'change' : 'changes'} from the last account on this device were not saved online yet. Continue as a guest and delete them?`,
              ),
            )
            if (started) navigate('/setup')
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
