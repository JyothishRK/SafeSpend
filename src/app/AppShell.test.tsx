import { fireEvent, render, screen } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AppShell from './AppShell'
import { getSyncStatusSnapshot, subscribeSyncStatus, syncWithServer } from '@/shared/services/sync/outbox'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'

vi.mock('@/shared/services/sync/outbox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/services/sync/outbox')>()),
  getSyncStatusSnapshot: vi.fn(),
  subscribeSyncStatus: vi.fn(),
  syncWithServer: vi.fn(),
}))

const idle = { syncing: false, lastError: null, justSynced: false } as const

function renderShell() {
  const router = createMemoryRouter(
    [
      { path: '/', element: <AppShell />, children: [{ index: true, element: <p>dashboard</p> }] },
      { path: '/setup', element: <p>setup page</p> },
      { path: '/welcome', element: <p>welcome page</p> },
    ],
    { initialEntries: ['/'] },
  )
  return render(<RouterProvider router={router} />)
}

describe('AppShell — reaching the dashboard without a budget yet', () => {
  beforeEach(() => {
    vi.mocked(subscribeSyncStatus).mockReturnValue(() => {})
    vi.mocked(getSyncStatusSnapshot).mockReturnValue(idle)
    useDataStore.setState({ budgets: {}, lastSyncAt: null, outbox: [] })
    useAuthStore.setState({ mode: 'authenticated', lastUserId: 'u1' })
  })

  it('shows a loading state instead of /setup while the first sync is still pending', () => {
    renderShell()
    expect(screen.getByText(/loading your data/i)).toBeInTheDocument()
    expect(screen.queryByText('dashboard')).not.toBeInTheDocument()
  })

  it('offers a retry instead of falling through to /setup when the first sync fails', () => {
    vi.mocked(getSyncStatusSnapshot).mockReturnValue({ ...idle, lastError: 'network' })
    renderShell()
    expect(screen.getByText(/couldn't load your data/i)).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /retry/i }))
    expect(syncWithServer).toHaveBeenCalledTimes(1)
  })

  it('moves on once the first sync completes and still finds no budget', () => {
    useDataStore.setState({ lastSyncAt: '2027-02-01T00:00:00.000Z' })
    renderShell()
    expect(screen.queryByText(/loading your data/i)).not.toBeInTheDocument()
    expect(screen.getByText('setup page')).toBeInTheDocument()
  })

  it('shows the dashboard once a budget is present, even with no sync yet', () => {
    const month = new Date().toISOString().slice(0, 7)
    useDataStore.setState({ budgets: { [month]: { month, amount: 100, updatedAt: '' } } })
    renderShell()
    expect(screen.getByText('dashboard')).toBeInTheDocument()
  })

  it("never blocks a guest with genuinely no budget — guests aren't waiting on a sync", () => {
    useAuthStore.setState({ mode: 'guest' })
    renderShell()
    expect(screen.queryByText(/loading your data/i)).not.toBeInTheDocument()
    expect(screen.getByText('setup page')).toBeInTheDocument()
  })
})
