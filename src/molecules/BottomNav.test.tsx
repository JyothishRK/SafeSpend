import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import { BottomNav } from './BottomNav'

function renderNav(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <BottomNav onAdd={vi.fn()} />
    </MemoryRouter>,
  )
}

describe('BottomNav', () => {
  it('renders a link for every tab', () => {
    renderNav()
    expect(screen.getByRole('link', { name: 'Today' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Calendar' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Analytics' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Profile' })).toBeInTheDocument()
  })

  it('marks the current route active and leaves the rest inactive', () => {
    renderNav('/calendar')
    expect(screen.getByRole('link', { name: 'Calendar' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current')
  })

  it('treats "/" as exact-match, not active on other routes', () => {
    renderNav('/calendar')
    expect(screen.getByRole('link', { name: 'Today' })).not.toHaveAttribute('aria-current')
  })

  it('fires onAdd when the FAB is clicked', () => {
    const onAdd = vi.fn()
    render(
      <MemoryRouter>
        <BottomNav onAdd={onAdd} />
      </MemoryRouter>,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Add expense' }))
    expect(onAdd).toHaveBeenCalledTimes(1)
  })
})
