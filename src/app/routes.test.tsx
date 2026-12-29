import { render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuthStore } from '@/shared/stores/useAuthStore'

vi.mock('@/app/AppShell', () => ({ default: () => <p>app shell</p> }))
vi.mock('@/pages/auth/LoginPage', () => ({ default: () => <p>login page</p> }))

describe('RedirectIfSignedIn (the /login guard)', () => {
  beforeEach(() => {
    useAuthStore.setState({ mode: 'anonymous', lastUserId: null })
  })

  it('sends an already-signed-in user straight to the dashboard', async () => {
    useAuthStore.setState({ mode: 'authenticated' })
    const { router } = await import('./routes')
    const r = createMemoryRouter(router.routes, { initialEntries: ['/login'] })
    render(<RouterProvider router={r} />)
    expect(await screen.findByText('app shell')).toBeInTheDocument()
    expect(screen.queryByText('login page')).not.toBeInTheDocument()
  })

  it('still lets a guest reach the login form', async () => {
    useAuthStore.setState({ mode: 'guest' })
    const { router } = await import('./routes')
    const r = createMemoryRouter(router.routes, { initialEntries: ['/login'] })
    render(<RouterProvider router={r} />)
    expect(await screen.findByText('login page')).toBeInTheDocument()
  })

  it('still lets a signed-out visitor reach the login form', async () => {
    useAuthStore.setState({ mode: 'anonymous' })
    const { router } = await import('./routes')
    const r = createMemoryRouter(router.routes, { initialEntries: ['/login'] })
    render(<RouterProvider router={r} />)
    expect(await screen.findByText('login page')).toBeInTheDocument()
  })
})
