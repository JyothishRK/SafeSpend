import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Sheet, SheetContent } from './sheet'

/** Forces useReducedMotion() to true so Sheet's close path is the
 * synchronous branch (no motion/react animation to await in jsdom). */
function mockReducedMotion(matches: boolean) {
  vi.spyOn(window, 'matchMedia').mockImplementation((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? matches : false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  }))
}

afterEach(() => {
  vi.restoreAllMocks()
})

/** A real, stateful open/close toggle — the basic tests above spy on
 * onOpenChange without ever actually flipping `open`, which is fine for
 * those but hides the real close transition the history logic hooks into. */
function ControlledSheet({ title = 'Add expense' }: { title?: string }) {
  const [open, setOpen] = useState(true)
  return (
    <>
      {!open && <button onClick={() => setOpen(true)}>Reopen</button>}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent title={title}>
          <p>Sheet body</p>
        </SheetContent>
      </Sheet>
    </>
  )
}

/** Two sheets, the inner one openable from within the outer — mirrors the
 * ExpenseDetailsSheet → ManageRecurringSheet nesting in the real app. */
function NestedControlledSheets() {
  const [outerOpen, setOuterOpen] = useState(true)
  const [innerOpen, setInnerOpen] = useState(false)
  return (
    <>
      <Sheet open={outerOpen} onOpenChange={setOuterOpen}>
        <SheetContent title="Outer">
          <button onClick={() => setInnerOpen(true)}>Open inner</button>
        </SheetContent>
      </Sheet>
      <Sheet open={innerOpen} onOpenChange={setInnerOpen}>
        <SheetContent title="Inner">
          <p>Inner body</p>
        </SheetContent>
      </Sheet>
    </>
  )
}

describe('Sheet — hardware/gesture Back button', () => {
  it('pushes a history entry while open', () => {
    mockReducedMotion(true)
    render(<ControlledSheet />)
    expect(window.history.state).toMatchObject({ safespendSheet: true })
  })

  it('Back closes the sheet instead of leaving it open over the page behind it', async () => {
    mockReducedMotion(true)
    render(<ControlledSheet />)
    expect(screen.getByText('Add expense')).toBeInTheDocument()

    act(() => {
      window.history.back()
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    expect(await screen.findByText('Reopen')).toBeInTheDocument()
    expect(screen.queryByText('Add expense')).not.toBeInTheDocument()
  })

  it('closing via the X button consumes the pushed entry (no stale Back history)', async () => {
    mockReducedMotion(true)
    const user = userEvent.setup()
    const before = window.history.state
    render(<ControlledSheet />)
    expect(window.history.state).toMatchObject({ safespendSheet: true })

    await user.click(screen.getByRole('button', { name: 'Close' }))

    expect(await screen.findByText('Reopen')).toBeInTheDocument()
    // history.back() navigates asynchronously in jsdom (as in real browsers) —
    // once it lands, we're back on whatever entry preceded the sheet's own.
    await waitFor(() => expect(window.history.state).toEqual(before))
  })

  it('reopening after a close pushes exactly one fresh entry', async () => {
    mockReducedMotion(true)
    const user = userEvent.setup()
    const before = window.history.state
    render(<ControlledSheet />)
    await user.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(window.history.state).toEqual(before))

    await user.click(screen.getByRole('button', { name: 'Reopen' }))

    expect(window.history.state).toMatchObject({ safespendSheet: true })
    expect(screen.getByText('Add expense')).toBeInTheDocument()
  })

  it('nested sheets: one Back press closes only the inner sheet, leaving the outer one open', async () => {
    mockReducedMotion(true)
    const user = userEvent.setup()
    render(<NestedControlledSheets />)
    await user.click(screen.getByRole('button', { name: 'Open inner' }))
    expect(screen.getByText('Inner body')).toBeInTheDocument()

    act(() => {
      window.history.back()
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    expect(await screen.findByText('Outer')).toBeInTheDocument()
    expect(screen.queryByText('Inner body')).not.toBeInTheDocument()
  })

  it('nested sheets: a second Back press then closes the outer sheet too', async () => {
    mockReducedMotion(true)
    const user = userEvent.setup()
    render(<NestedControlledSheets />)
    await user.click(screen.getByRole('button', { name: 'Open inner' }))

    act(() => {
      window.history.back()
      window.dispatchEvent(new PopStateEvent('popstate'))
    })
    expect(await screen.findByText('Outer')).toBeInTheDocument()

    act(() => {
      window.history.back()
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    expect(screen.queryByText('Outer')).not.toBeInTheDocument()
  })
})

describe('Sheet', () => {
  it('renders the title and children when open', () => {
    mockReducedMotion(true)
    render(
      <Sheet open onOpenChange={vi.fn()}>
        <SheetContent title="Add expense">
          <p>Sheet body</p>
        </SheetContent>
      </Sheet>,
    )
    expect(screen.getByText('Add expense')).toBeInTheDocument()
    expect(screen.getByText('Sheet body')).toBeInTheDocument()
  })

  it('renders nothing when closed', () => {
    mockReducedMotion(true)
    render(
      <Sheet open={false} onOpenChange={vi.fn()}>
        <SheetContent title="Add expense">
          <p>Sheet body</p>
        </SheetContent>
      </Sheet>,
    )
    expect(screen.queryByText('Add expense')).not.toBeInTheDocument()
  })

  it('clicking the Close button calls onOpenChange(false) under reduced motion (synchronous, no animation to await)', async () => {
    mockReducedMotion(true)
    const user = userEvent.setup()
    const onOpenChange = vi.fn()
    render(
      <Sheet open onOpenChange={onOpenChange}>
        <SheetContent title="Add expense">
          <p>Sheet body</p>
        </SheetContent>
      </Sheet>,
    )
    await user.click(screen.getByRole('button', { name: 'Close' }))
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })
})
