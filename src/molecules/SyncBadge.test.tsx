import { render, screen } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SyncBadge } from './SyncBadge'
import { getSyncStatusSnapshot, subscribeSyncStatus } from '@/shared/services/sync/outbox'
import { useDataStore } from '@/shared/stores/useDataStore'

vi.mock('@/shared/services/sync/outbox')

function setOnline(value: boolean) {
  Object.defineProperty(navigator, 'onLine', { value, configurable: true })
}

describe('SyncBadge', () => {
  beforeEach(() => {
    vi.mocked(subscribeSyncStatus).mockReturnValue(() => {})
    useDataStore.setState({ outbox: [] })
    setOnline(true)
  })

  it('renders nothing when nothing is pending', () => {
    vi.mocked(getSyncStatusSnapshot).mockReturnValue({ syncing: false, lastError: null })
    const { container } = render(<SyncBadge />)
    expect(container).toBeEmptyDOMElement()
  })

  it('shows a syncing indicator while syncing', () => {
    vi.mocked(getSyncStatusSnapshot).mockReturnValue({ syncing: true, lastError: null })
    render(<SyncBadge />)
    expect(screen.getByText(/syncing/i)).toBeInTheDocument()
  })

  it('shows an error message when the last sync failed', () => {
    vi.mocked(getSyncStatusSnapshot).mockReturnValue({ syncing: false, lastError: 'network' })
    render(<SyncBadge />)
    expect(screen.getByText(/couldn't sync/i)).toBeInTheDocument()
  })

  it('shows the pending-offline-changes count when offline with a queued outbox', () => {
    vi.mocked(getSyncStatusSnapshot).mockReturnValue({ syncing: false, lastError: null })
    useDataStore.setState({ outbox: [{ opId: '1', entity: 'expense', op: 'create', payload: {}, ts: '' }] })
    setOnline(false)
    render(<SyncBadge />)
    expect(screen.getByText(/1 change will sync when you're back online/i)).toBeInTheDocument()
  })

  it('renders nothing when pending but online (will sync on its own)', () => {
    vi.mocked(getSyncStatusSnapshot).mockReturnValue({ syncing: false, lastError: null })
    useDataStore.setState({ outbox: [{ opId: '1', entity: 'expense', op: 'create', payload: {}, ts: '' }] })
    setOnline(true)
    const { container } = render(<SyncBadge />)
    expect(container).toBeEmptyDOMElement()
  })
})
