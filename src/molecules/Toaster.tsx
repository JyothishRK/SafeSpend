import { AlertCircle, CheckCircle2, Info } from 'lucide-react'
import { cn } from '@/shared/lib/cn'
import { useToastStore } from '@/shared/stores/useToastStore'

const icons = { default: Info, success: CheckCircle2, error: AlertCircle }

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts)
  const dismiss = useToastStore((s) => s.dismiss)
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-3 z-100 flex flex-col items-center gap-2 px-4"
    >
      {toasts.map((t) => {
        const Icon = icons[t.variant]
        return (
          <button
            key={t.id}
            onClick={() => dismiss(t.id)}
            className={cn(
              'pointer-events-auto flex max-w-sm animate-pop-in items-center gap-2.5 rounded-2xl border bg-card px-4 py-3 text-left text-[13px] font-medium shadow-soft',
              t.variant === 'error' && 'text-destructive',
              t.variant === 'success' && 'text-primary',
            )}
          >
            <Icon className="size-4 shrink-0" />
            {t.message}
          </button>
        )
      })}
    </div>
  )
}
