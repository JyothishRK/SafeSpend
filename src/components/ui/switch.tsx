import * as SwitchPrimitive from '@radix-ui/react-switch'
import { motion, useReducedMotion } from 'motion/react'
import * as React from 'react'
import { cn } from '@/lib/cn'

const SPRING = { type: 'spring', bounce: 0.2, duration: 0.35 } as const

const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitive.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>
>(({ className, checked, defaultChecked, onCheckedChange, ...props }, ref) => {
  const reduceMotion = useReducedMotion()
  // Radix owns the checked state internally for uncontrolled usage, so mirror it locally: seed
  // from the incoming props, resync whenever a controlled `checked` prop changes, and update on
  // every Radix change event (which fires for both controlled and uncontrolled toggles). That
  // gives the Motion thumb a real boolean to animate off regardless of which mode the caller uses.
  const [isChecked, setIsChecked] = React.useState(checked ?? defaultChecked ?? false)

  React.useEffect(() => {
    if (checked !== undefined) setIsChecked(checked)
  }, [checked])

  const handleCheckedChange = (next: boolean) => {
    setIsChecked(next)
    onCheckedChange?.(next)
  }

  return (
    <SwitchPrimitive.Root
      ref={ref}
      checked={checked}
      defaultChecked={defaultChecked}
      onCheckedChange={handleCheckedChange}
      className={cn(
        'inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-transparent transition-colors duration-200 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50 data-[state=checked]:bg-primary data-[state=unchecked]:bg-muted-foreground/25',
        className,
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb asChild>
        <motion.span
          // Thumb stays white in both themes — a dark thumb on a dark track loses the off state.
          className="pointer-events-none block h-6 rounded-full bg-white shadow-[0_1px_2px_rgb(0_0_0/0.16),0_4px_10px_rgb(0_0_0/0.12)]"
          initial={false}
          animate={{ x: isChecked ? 20 : 0, width: 24 }}
          // Stretch inward from the pinned edge so the thumb never overruns the 44px track.
          whileTap={reduceMotion ? undefined : { width: 28, x: isChecked ? 16 : 0 }}
          transition={reduceMotion ? { duration: 0.15 } : SPRING}
        />
      </SwitchPrimitive.Thumb>
    </SwitchPrimitive.Root>
  )
})
Switch.displayName = 'Switch'

export { Switch }
