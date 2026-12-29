import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import WelcomePage from './WelcomePage'

const LAUNCH = Date.parse('2027-01-07T08:01:00Z')

function open() {
  return render(
    <MemoryRouter initialEntries={['/welcome']}>
      <Routes>
        <Route path="/welcome" element={<WelcomePage />} />
        <Route path="/setup" element={<p>setup page</p>} />
        <Route path="/" element={<p>the budget</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

describe('WelcomePage', () => {
  beforeEach(() => {
    window.scrollTo = vi.fn() as typeof window.scrollTo
    useAuthStore.setState({ mode: 'anonymous', lastUserId: null })
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it.each(['guest', 'authenticated'] as const)('sends a %s straight to the budget', (mode) => {
    useAuthStore.setState({ mode })
    open()
    expect(screen.getByText('the budget')).toBeInTheDocument()
  })

  it('starts a guest from either button', async () => {
    for (const i of [0, 1]) {
      useAuthStore.setState({ mode: 'anonymous' })
      const { unmount } = open()
      await userEvent.click(screen.getAllByRole('button', { name: 'Start free' })[i])
      expect(useAuthStore.getState().mode).toBe('guest')
      expect(await screen.findByText(/setup page|the budget/)).toBeInTheDocument()
      unmount()
    }
  })

  it('does not say it is on Product Hunt before the launch', () => {
    vi.spyOn(Date, 'now').mockReturnValue(LAUNCH - 1)
    open()
    expect(screen.getByRole('heading', { name: /^Launching on Product Hunt on 7\sJanuary$/ })).toBeInTheDocument()
    expect(screen.queryByRole('link', { name: /Product Hunt/ })).toBeNull()
  })

  it('links to Product Hunt from the launch on', () => {
    vi.spyOn(Date, 'now').mockReturnValue(LAUNCH)
    open()
    const links = screen.getAllByRole('link', { name: /See SafeSpend on Product Hunt/ })
    expect(links).toHaveLength(2)
    for (const l of links) {
      expect(l).toHaveAttribute('href', 'https://www.producthunt.com/products/safespend-2')
      expect(l).toHaveAttribute('rel', 'noopener noreferrer')
    }
    expect(screen.queryByText(/Launching on Product Hunt/)).toBeNull()
  })

  it('moves tomorrow’s number with the slider', () => {
    open()
    const slider = screen.getByRole('slider', { name: 'If you spend $10 today' })
    fireEvent.change(slider, { target: { value: '160' } })
    expect(slider).toHaveAttribute('aria-valuetext', '$160 today, $70 safe to spend tomorrow')
    expect(screen.getByText('$70')).toBeInTheDocument()
  })

  it('switches the example conversation', async () => {
    open()
    const examples = within(screen.getByRole('group', { name: 'Example conversations with Claude' }))
    await userEvent.click(examples.getByRole('button', { name: 'Fix' }))
    expect(examples.getByRole('button', { name: 'Fix' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('That lunch was 14, not 12')).toBeInTheDocument()
    expect(screen.queryByText('Groceries')).toBeNull()
  })

  it('copies the connector address', async () => {
    const user = userEvent.setup()
    open()
    await user.click(screen.getByRole('button', { name: /Copy the connector address/ }))
    expect(await screen.findByText('Copied')).toBeInTheDocument()
    expect(await navigator.clipboard.readText()).toMatch(/^https?:\/\/.+\/mcp$/)
  })
})
