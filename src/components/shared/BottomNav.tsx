import { CalendarDays, ChartPie, House, Plus, UserRound } from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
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
  const reduceMotion = useReducedMotion()

  return (
    <nav
      aria-label="Main"
      className="glass fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md border-t border-white/20 pb-safe dark:border-white/10"
    >
      <div className="grid h-16 grid-cols-5 items-center">
        {tabs.map((tab, i) =>
          tab === null ? (
            <div key={i} className="flex justify-center">
              <motion.button
                onClick={onAdd}
                aria-label="Add expense"
                whileHover={reduceMotion ? undefined : { scale: 1.05 }}
                whileTap={{ scale: reduceMotion ? 0.98 : 0.92 }}
                transition={
                  reduceMotion
                    ? { duration: 0.1 }
                    : { type: 'spring', bounce: 0.25, duration: 0.3 }
                }
                className="-mt-6 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-fab"
              >
                <Plus className="size-6" strokeWidth={2.5} />
              </motion.button>
            </div>
          ) : (
            <NavLink
              key={tab.to}
              to={tab.to}
              end={tab.to === '/'}
              aria-label={tab.label}
              className={({ isActive }) =>
                cn(
                  'relative flex h-full flex-col items-center justify-center gap-0.5 text-[10px] font-medium tracking-[0.02em] transition-colors',
                  isActive ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
                )
              }
            >
              {({ isActive }) => (
                <>
                  <AnimatePresence>
                    {isActive && (
                      <motion.div
                        layoutId={reduceMotion ? undefined : 'bottom-nav-indicator'}
                        className="absolute top-0 h-1 w-8 rounded-full bg-primary"
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        transition={
                          reduceMotion
                            ? { type: 'tween', duration: 0.15 }
                            : { type: 'spring', bounce: 0, duration: 0.35 }
                        }
                      />
                    )}
                  </AnimatePresence>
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
