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
    // Wrapper carries the safe-area clearance so the pill itself stays a clean detached
    // shape — the home-indicator gap is offset, not internal padding on the glass surface.
    <div className="fixed inset-x-0 bottom-0 z-40 px-4 pb-safe">
      <nav
        aria-label="Main"
        className="glass relative mx-auto mb-4 flex h-16 w-full max-w-md items-center justify-around rounded-full"
      >
        {tabs.map((tab, i) =>
          tab === null ? (
            <div key={i} className="relative flex flex-1 items-center justify-center">
              <div
                aria-hidden
                className="pointer-events-none absolute size-16 rounded-full bg-primary/40 blur-xl"
              />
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
                className="relative -mt-6 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-fab outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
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
              className="relative flex flex-1 items-center justify-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              {({ isActive }) => (
                <motion.span
                  whileTap={reduceMotion ? undefined : { scale: 0.92 }}
                  className="relative flex size-11 items-center justify-center rounded-full"
                >
                  <AnimatePresence>
                    {isActive && (
                      <motion.div
                        layoutId={reduceMotion ? undefined : 'bottom-nav-indicator'}
                        className="absolute inset-0 rounded-full bg-primary"
                        initial={{ opacity: 0, scale: 0.7 }}
                        animate={{ opacity: 1, scale: 1 }}
                        exit={{ opacity: 0, scale: 0.7 }}
                        transition={
                          reduceMotion
                            ? { type: 'tween', duration: 0.15 }
                            : { type: 'spring', bounce: 0, duration: 0.35 }
                        }
                      />
                    )}
                  </AnimatePresence>
                  <tab.icon
                    className={cn(
                      'relative size-5.5 transition-colors',
                      isActive
                        ? 'text-primary-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                    strokeWidth={isActive ? 2.4 : 1.8}
                  />
                </motion.span>
              )}
            </NavLink>
          ),
        )}
      </nav>
    </div>
  )
}
