import { render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { OfflineBanner } from './OfflineBanner'
import { useMaintenance } from '@/molecules/useMaintenance'
import { useOnlineStatus } from '@/molecules/useOnlineStatus'
import { useServerWaking } from '@/molecules/useServerWaking'

vi.mock('@/molecules/useMaintenance')
vi.mock('@/molecules/useOnlineStatus')
vi.mock('@/molecules/useServerWaking')

describe('OfflineBanner', () => {
  it('shows the offline banner when offline', () => {
    vi.mocked(useOnlineStatus).mockReturnValue(false)
    vi.mocked(useServerWaking).mockReturnValue(false)
    render(<OfflineBanner />)
    expect(screen.getByText(/you're offline/i)).toBeInTheDocument()
  })

  it('shows the waking banner when online but the server is waking', () => {
    vi.mocked(useOnlineStatus).mockReturnValue(true)
    vi.mocked(useServerWaking).mockReturnValue(true)
    render(<OfflineBanner />)
    expect(screen.getByText(/waking up the server/i)).toBeInTheDocument()
  })

  it('renders nothing when online and not waking', () => {
    vi.mocked(useOnlineStatus).mockReturnValue(true)
    vi.mocked(useServerWaking).mockReturnValue(false)
    const { container } = render(<OfflineBanner />)
    expect(container).toBeEmptyDOMElement()
  })

  it('prioritizes the offline banner over the waking banner', () => {
    vi.mocked(useOnlineStatus).mockReturnValue(false)
    vi.mocked(useServerWaking).mockReturnValue(true)
    render(<OfflineBanner />)
    expect(screen.getByText(/you're offline/i)).toBeInTheDocument()
    expect(screen.queryByText(/waking up the server/i)).not.toBeInTheDocument()
  })

  it('says that changes are kept during maintenance', () => {
    vi.mocked(useOnlineStatus).mockReturnValue(true)
    vi.mocked(useServerWaking).mockReturnValue(true)
    vi.mocked(useMaintenance).mockReturnValue(true)
    render(<OfflineBanner />)
    expect(screen.getByText(/maintenance.*saved on this device/i)).toBeInTheDocument()
    expect(screen.queryByText(/waking up the server/i)).not.toBeInTheDocument()
  })
})
