import * as DialogPrimitive from '@radix-ui/react-dialog'
import { X } from 'lucide-react'
import {
  type AnimationPlaybackControlsWithThen,
  animate,
  useMotionValue,
  useReducedMotion,
  useTransform,
  useVelocity,
} from 'motion/react'
import * as React from 'react'
import { cn } from '@/shared/lib/cn'
import { SPRING_BOUNCY } from '@/shared/lib/motion'

/** Bottom sheet — the app's primary editing surface on mobile. */

interface SheetContextValue {
  /** The real close — flips the caller's `open` state. Call once any exit animation has settled. */
  close: () => void
  /**
   * SheetContent registers a handler here so Escape / backdrop-click / the X button animate the
   * sheet away instead of vanishing instantly. Left empty under reduced motion, where Radix's
   * default behavior plus the `motion-reduce:` fade classes below take over instead.
   */
  interceptClose: React.MutableRefObject<(() => void) | null>
}

const SheetContext = React.createContext<SheetContextValue | null>(null)

function useSheetContext() {
  const ctx = React.useContext(SheetContext)
  if (!ctx) throw new Error('SheetContent must be rendered inside <Sheet>')
  return ctx
}

// Every open sheet pushes one entry here (LIFO, matching browser history order) so the
// hardware/gesture Back button closes the topmost sheet instead of navigating the page
// underneath it. Only the top entry reacts to a given Back press — an outer sheet's entry
// sits untouched further back in history until the inner one has been dealt with.
let openSheetStack: symbol[] = []

function Sheet({ open, onOpenChange, ...props }: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Root>) {
  const interceptClose = React.useRef<(() => void) | null>(null)

  const handleOpenChange = React.useCallback(
    (next: boolean) => {
      if (!next && interceptClose.current) {
        interceptClose.current()
        return
      }
      onOpenChange?.(next)
    },
    [onOpenChange],
  )

  const ctx = React.useMemo<SheetContextValue>(
    () => ({ close: () => onOpenChange?.(false), interceptClose }),
    [onOpenChange],
  )

  // Owns a browser history entry for as long as this sheet is open, claimed at mount and
  // released however the sheet comes to close (Back, the X button, a selection, etc).
  const ownedEntry = React.useRef<symbol | null>(null)

  // Callers often pass an inline onOpenChange (a new function every render), so handleOpenChange
  // isn't a stable reference — read it through a ref instead of putting it in the effect's deps,
  // or the effect below would tear down and rebuild its history entry on every render.
  const handleOpenChangeRef = React.useRef(handleOpenChange)
  handleOpenChangeRef.current = handleOpenChange

  React.useEffect(() => {
    if (!open) return
    const entry = Symbol('sheet-history-entry')
    ownedEntry.current = entry
    openSheetStack.push(entry)
    window.history.pushState({ safespendSheet: true }, '')

    const onPopState = () => {
      // A Back press only ever consumes the single most recent entry — if that isn't ours,
      // it belongs to a sheet opened after us (or to real page navigation) and we stay put.
      if (openSheetStack[openSheetStack.length - 1] !== entry) return
      openSheetStack.pop()
      ownedEntry.current = null
      handleOpenChangeRef.current(false)
    }
    window.addEventListener('popstate', onPopState)

    return () => {
      window.removeEventListener('popstate', onPopState)
      // Closing by anything other than Back leaves our history entry stranded — consume it
      // ourselves so Back history doesn't fill up with stale entries.
      if (ownedEntry.current === entry) {
        ownedEntry.current = null
        openSheetStack = openSheetStack.filter((e) => e !== entry)
        window.history.back()
      }
    }
  }, [open])

  return (
    <SheetContext.Provider value={ctx}>
      <DialogPrimitive.Root open={open} onOpenChange={handleOpenChange} {...props} />
    </SheetContext.Provider>
  )
}

const SheetTrigger = DialogPrimitive.Trigger
const SheetClose = DialogPrimitive.Close

// Drag-to-dismiss tuning.
const DISMISS_DISTANCE_RATIO = 0.35 // drag past 35% of the sheet's height commits a close
const DISMISS_VELOCITY = 800 // px/s downward — a fling past this commits regardless of distance
const RUBBERBAND_CONSTANT = 0.55

function rubberband(overshoot: number, dimension: number) {
  return (overshoot * dimension * RUBBERBAND_CONSTANT) / (dimension + RUBBERBAND_CONSTANT * Math.abs(overshoot))
}

const SheetContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { title: string }
>(({ className, children, title, ...props }, forwardedRef) => {
  const { close, interceptClose } = useSheetContext()
  const reduceMotion = useReducedMotion() ?? false

  const panelRef = React.useRef<HTMLDivElement | null>(null)
  const overlayRef = React.useRef<HTMLDivElement | null>(null)
  const activeAnimation = React.useRef<AnimationPlaybackControlsWithThen | null>(null)
  const dragStartY = React.useRef(0)
  const pointerId = React.useRef<number | null>(null)

  // y = 0 is the resting (fully open) position; positive is dragged/animated toward off-screen.
  // Rest at 0 and let CSS handle the slide-up entrance (see the panel's `animate-slide-up`) — the
  // MotionValue only ever drives the interruptible drag/dismiss, so it's robust across remounts.
  const y = useMotionValue(0)
  const yVelocity = useVelocity(y)
  const overlayOpacity = useTransform(y, (v) => 1 - Math.min(Math.max(v, 0) / 320, 1))

  const setPanelRef = React.useCallback(
    (node: HTMLDivElement | null) => {
      panelRef.current = node
      if (typeof forwardedRef === 'function') forwardedRef(node)
      else if (forwardedRef) (forwardedRef as React.MutableRefObject<HTMLDivElement | null>).current = node
      // This component stays mounted in the tree; only Radix's DOM node re-attaches per open. Reset
      // the shared MotionValue to rest on each attach so a prior close's off-screen value doesn't stick.
      if (node) {
        activeAnimation.current?.stop()
        y.set(0)
        node.style.transform = 'translateY(0px)'
      }
    },
    [forwardedRef, y],
  )

  // Drive the transform/opacity straight off the motion values — no CSS transitions, so an
  // in-flight animation (spring or drag) can always be read at its live value and redirected.
  React.useLayoutEffect(
    () =>
      y.on('change', (v) => {
        if (panelRef.current) panelRef.current.style.transform = `translateY(${v}px)`
      }),
    [y],
  )
  React.useLayoutEffect(
    () =>
      overlayOpacity.on('change', (v) => {
        if (overlayRef.current) overlayRef.current.style.opacity = String(v)
      }),
    [overlayOpacity],
  )

  const runClose = React.useCallback(
    (velocity: number) => {
      activeAnimation.current?.stop()
      const panelHeight = panelRef.current?.getBoundingClientRect().height ?? window.innerHeight
      const target = Math.max(panelHeight, window.innerHeight) + 40
      // Momentum-driven — a little bounce is right here, and the release velocity carries
      // straight into the spring so there's no seam between the drag and the exit.
      activeAnimation.current = animate(y, target, {
        ...SPRING_BOUNCY,
        velocity,
        onComplete: close,
      })
    },
    [close, y],
  )

  React.useEffect(() => {
    interceptClose.current = reduceMotion ? null : () => runClose(0)
    return () => {
      interceptClose.current = null
    }
  }, [reduceMotion, runClose, interceptClose])

  const onHandlePointerDown = (e: React.PointerEvent) => {
    if (reduceMotion) return
    e.currentTarget.setPointerCapture(e.pointerId)
    pointerId.current = e.pointerId
    activeAnimation.current?.stop() // grabbing mid-animation starts the drag from the live value
    dragStartY.current = e.clientY - y.get()
  }

  const onHandlePointerMove = (e: React.PointerEvent) => {
    if (pointerId.current !== e.pointerId) return
    const raw = e.clientY - dragStartY.current
    if (raw < 0) {
      const panelHeight = panelRef.current?.getBoundingClientRect().height ?? window.innerHeight
      y.set(-rubberband(-raw, panelHeight))
    } else {
      y.set(raw)
    }
  }

  const endDrag = (e: React.PointerEvent) => {
    if (pointerId.current !== e.pointerId) return
    pointerId.current = null
    const panelHeight = panelRef.current?.getBoundingClientRect().height ?? window.innerHeight
    const dragged = y.get()
    const velocity = yVelocity.get()
    const shouldDismiss = dragged > panelHeight * DISMISS_DISTANCE_RATIO || velocity > DISMISS_VELOCITY
    if (shouldDismiss) {
      runClose(velocity)
    } else {
      activeAnimation.current = animate(y, 0, { ...SPRING_BOUNCY, velocity })
    }
  }

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        ref={overlayRef}
        className="fixed inset-0 z-50 bg-black/25 backdrop-blur-md data-[state=open]:animate-fade-in motion-reduce:data-[state=closed]:animate-fade-out"
      />
      <DialogPrimitive.Content
        ref={setPanelRef}
        className={cn(
          'fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[92dvh] w-full max-w-md flex-col rounded-t-4xl glass-strong outline-none motion-safe:data-[state=open]:animate-slide-up motion-reduce:data-[state=open]:animate-fade-in motion-reduce:data-[state=closed]:animate-fade-out',
          className,
        )}
        {...props}
      >
        <div
          onPointerDown={onHandlePointerDown}
          onPointerMove={onHandlePointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className="shrink-0 touch-none select-none"
        >
          <div className="mx-auto mt-2.5 h-1 w-9 cursor-grab rounded-full bg-muted-foreground/30 active:cursor-grabbing" />
          <div className="flex items-center justify-between px-5 pt-3 pb-1">
            <DialogPrimitive.Title className="text-[17px] font-semibold tracking-[-0.01em]">
              {title}
            </DialogPrimitive.Title>
            <DialogPrimitive.Close
              aria-label="Close"
              onPointerDown={(e) => e.stopPropagation()}
              className="-mr-2 flex size-11 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted"
            >
              <X className="size-4" />
            </DialogPrimitive.Close>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))]">
          {children}
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
})
SheetContent.displayName = 'SheetContent'

export { Sheet, SheetClose, SheetContent, SheetTrigger }
