import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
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
