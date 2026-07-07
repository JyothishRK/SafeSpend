import { CalendarDays, ChartPie, House, Plus, UserRound } from 'lucide-react'
import { NavLink } from 'react-router-dom'
import { cn } from '@/lib/cn'

const tabs = [
  { to: '/', label: 'Today', icon: House },
  { to: '/calendar', label: 'Calendar', icon: CalendarDays },
  null, // FAB slot
  { to: '/analytics', label: 'Analytics', icon: ChartPie },
  { to: '/profile', label: 'Profile', icon: UserRound },
] as const

interface BottomNavProps {
  onAdd: () => void
}

export function BottomNav({ onAdd }: BottomNavProps) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md border-t border-border/60 bg-card/90 pb-safe backdrop-blur-lg"
    >
      <div className="grid h-16 grid-cols-5 items-center">
        {tabs.map((tab, i) =>
          tab === null ? (
            <div key={i} className="flex justify-center">
              <button
                onClick={onAdd}
                aria-label="Add expense"
                className="-mt-6 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-fab transition-transform hover:scale-105 active:scale-95"
              >
                <Plus className="size-6" strokeWidth={2.5} />
              </button>
            </div>
          ) : (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.to === '/'}
              aria-label={tab.label}
              className={({ isActive }) =>
                cn(
                  'flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors',
                  isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <tab.icon className="size-5.5" strokeWidth={isActive ? 2.4 : 1.8} />
                  {tab.label}
                </>
              )}
            </NavLink>
          ),
        )}
      </div>
    </nav>
  )
}
