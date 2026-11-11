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
        const { action } = t
        const className = cn(
          'pointer-events-auto flex max-w-sm animate-pop-in items-center gap-2.5 rounded-2xl border bg-card px-4 py-3 text-left text-[13px] font-medium shadow-soft',
          t.variant === 'error' && 'text-destructive',
          t.variant === 'success' && 'text-primary',
        )
        // With an action the body is a plain container, so no button nests in a button.
        if (action) {
          return (
            <div key={t.id} className={cn(className, 'py-1 pr-1')}>
              <Icon className="size-4 shrink-0" />
              {t.message}
              <button
                type="button"
                onClick={() => {
                  action.onClick()
                  dismiss(t.id)
                }}
                className="ml-1 min-h-11 min-w-11 rounded-xl px-3 font-semibold text-foreground underline underline-offset-2"
              >
                {action.label}
              </button>
            </div>
          )
        }
        return (
          <button key={t.id} onClick={() => dismiss(t.id)} className={className}>
            <Icon className="size-4 shrink-0" />
            {t.message}
          </button>
        )
      })}
    </div>
  )
}
