import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { PullToRefresh } from './PullToRefresh'

function setScrollY(value: number) {
  Object.defineProperty(window, 'scrollY', { value, configurable: true })
}

/** Drag straight down by `dy` px of finger travel (the indicator moves half that). */
function drag(dy: number, dx = 0) {
  const el = screen.getByText('content')
  fireEvent.touchStart(el, { touches: [{ clientX: 100, clientY: 100 }] })
  fireEvent.touchMove(el, {
    touches: [{ clientX: 100 + dx, clientY: 100 + dy / 2 }],
  })
  fireEvent.touchMove(el, {
    touches: [{ clientX: 100 + dx, clientY: 100 + dy }],
  })
  fireEvent.touchEnd(el, { touches: [] })
}

function setup(props: { disabled?: boolean } = {}) {
  const onRefresh = vi.fn().mockResolvedValue(undefined)
  render(
    <PullToRefresh onRefresh={onRefresh} {...props}>
      <p>content</p>
    </PullToRefresh>,
  )
  return onRefresh
}

afterEach(() => setScrollY(0))

describe('PullToRefresh', () => {
  it('calls onRefresh when released past the threshold and announces it until settled', async () => {
    let finish!: () => void
    const onRefresh = vi.fn(() => new Promise<void>((r) => (finish = r)))
    render(
      <PullToRefresh onRefresh={onRefresh}>
        <p>content</p>
      </PullToRefresh>,
    )
    drag(160)
    await waitFor(() => expect(onRefresh).toHaveBeenCalledTimes(1))
    expect(screen.getByRole('status')).toHaveTextContent('Refreshing')
    finish()
    await waitFor(() => expect(screen.getByRole('status')).not.toHaveTextContent('Refreshing'))
  })

  it('does not refresh when released below the threshold', async () => {
    const onRefresh = setup()
    drag(80)
    await Promise.resolve()
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('does not refresh when disabled', async () => {
    const onRefresh = setup({ disabled: true })
    drag(160)
    await Promise.resolve()
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('does not refresh when the page is scrolled down', async () => {
    setScrollY(120)
    const onRefresh = setup()
    drag(160)
    await Promise.resolve()
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('ignores a mostly horizontal swipe', async () => {
    const onRefresh = setup()
    drag(160, 200)
    await Promise.resolve()
    expect(onRefresh).not.toHaveBeenCalled()
  })

  it('does nothing while a dialog is open', async () => {
    const onRefresh = setup()
    const dialog = document.createElement('div')
    dialog.setAttribute('role', 'dialog')
    document.body.appendChild(dialog)
    drag(160)
    dialog.remove()
    await Promise.resolve()
    expect(onRefresh).not.toHaveBeenCalled()
  })
})
