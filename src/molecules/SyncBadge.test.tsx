import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SyncBadge } from './SyncBadge'
import { getSyncStatusSnapshot, subscribeSyncStatus, syncWithServer } from '@/shared/services/sync/outbox'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import type { OutboxOp } from '@/types'

// Only the status pub/sub is faked — the outbox counters stay real so the
// badge is tested against the same pending/parked split the drain uses.
vi.mock('@/shared/services/sync/outbox', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/shared/services/sync/outbox')>()),
  getSyncStatusSnapshot: vi.fn(),
  subscribeSyncStatus: vi.fn(),
  syncWithServer: vi.fn(),
}))

const idle = { syncing: false, lastError: null, justSynced: false } as const

function op(overrides: Partial<OutboxOp> = {}): OutboxOp {
  return { opId: '1', entity: 'expense', op: 'create', payload: {}, ts: '', ...overrides }
}

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true })
}

function renderBadge() {
  return render(
    <MemoryRouter>
      <SyncBadge />
    </MemoryRouter>,
  )
}

describe('SyncBadge', () => {
  beforeEach(() => {
    vi.mocked(subscribeSyncStatus).mockReturnValue(() => {})
    vi.mocked(getSyncStatusSnapshot).mockReturnValue(idle)
    useDataStore.setState({ outbox: [] })
    useAuthStore.setState({ mode: 'anonymous' })
    setOnline(true)
  })

  it('renders nothing when nothing is pending', () => {
    const { container } = renderBadge()
    expect(container).toBeEmptyDOMElement()
  })

  it('shows a syncing indicator while syncing', () => {
    vi.mocked(getSyncStatusSnapshot).mockReturnValue({ ...idle, syncing: true })
    renderBadge()
    expect(screen.getByText(/syncing/i)).toBeInTheDocument()
  })

  it('shows an error message when the last sync failed', () => {
    vi.mocked(getSyncStatusSnapshot).mockReturnValue({ ...idle, lastError: 'network' })
    renderBadge()
    fireEvent.click(screen.getByRole('button', { name: /tap to retry/i }))
    expect(syncWithServer).toHaveBeenCalledTimes(1)
  })

  it('shows the pending-offline-changes count when offline with a queued outbox', () => {
    useDataStore.setState({ outbox: [op()] })
    setOnline(false)
    renderBadge()
    expect(screen.getByText(/1 change will sync when you're back online/i)).toBeInTheDocument()
  })

  it('shows a pending count when online and not yet drained', () => {
    useDataStore.setState({ outbox: [op(), op({ opId: '2' })] })
    renderBadge()
    expect(screen.getByText(/2 changes pending/i)).toBeInTheDocument()
  })

  it('flags parked ops as needing attention, ahead of every other state', () => {
    useDataStore.setState({ outbox: [op({ status: 'parked', error: 'Category not found' })] })
    vi.mocked(getSyncStatusSnapshot).mockReturnValue({ ...idle, syncing: true })
    renderBadge()
    expect(screen.getByRole('link', { name: /1 sync issue/i })).toHaveAttribute('href', '/profile')
  })

  it('does not count a parked op as pending work', () => {
    useDataStore.setState({ outbox: [op({ status: 'parked' })] })
    setOnline(false)
    renderBadge()
    expect(screen.queryByText(/will sync when you're back online/i)).not.toBeInTheDocument()
  })

  it('flashes Synced after a clean drain', () => {
    vi.mocked(getSyncStatusSnapshot).mockReturnValue({ ...idle, justSynced: true })
    renderBadge()
    expect(screen.getByText('Synced')).toBeInTheDocument()
  })

  it('hides the badge entirely in guest mode, even with changes pending', () => {
    useAuthStore.setState({ mode: 'guest' })
    useDataStore.setState({ outbox: [op(), op({ opId: '2' })] })
    const { container } = renderBadge()
    expect(container).toBeEmptyDOMElement()
  })

  it('hides parked-issue and error states too in guest mode', () => {
    useAuthStore.setState({ mode: 'guest' })
    useDataStore.setState({ outbox: [op({ status: 'parked', error: 'Category not found' })] })
    vi.mocked(getSyncStatusSnapshot).mockReturnValue({ ...idle, lastError: 'network' })
    const { container } = renderBadge()
    expect(container).toBeEmptyDOMElement()
  })
})
