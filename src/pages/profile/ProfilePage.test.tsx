import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { exportApi, meApi } from '@/shared/services/api/endpoints'
import * as subscribe from '@/pages/profile/services/subscribe'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { useToastStore } from '@/shared/stores/useToastStore'
import ProfilePage from './ProfilePage'

vi.mock('@/shared/services/api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/shared/services/api/client')>()
  return { ...actual, isApiEnabled: true }
})

const user = { id: 'u1', email: 'a@b.co', name: 'Alice' }

function open() {
  return render(
    <MemoryRouter initialEntries={['/profile']}>
      <Routes>
        <Route path="/profile" element={<ProfilePage />} />
        <Route path="/register" element={<p>register page</p>} />
        <Route path="/" element={<p>the dashboard</p>} />
        <Route path="/setup" element={<p>setup page</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

function lastToastMessage() {
  const { toasts } = useToastStore.getState()
  return toasts.at(-1)?.message
}

describe('ProfilePage', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    window.scrollTo = vi.fn() as typeof window.scrollTo
    useAuthStore.setState({ mode: 'authenticated', user: user as never, accessToken: 't', lastUserId: 'u1' })
    useDataStore.getState().resetAll()
    useSettingsStore.setState({
      notifications: {
        enabled: true,
        dailyReminder: true,
        morningDigest: true,
        threshold80: true,
        threshold90: true,
        threshold100: true,
      },
    })
    useToastStore.setState({ toasts: [] })
    vi.spyOn(subscribe, 'hasActivePushSubscription').mockResolvedValue(false)
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('shows no toggle for a guest and sends them to register', async () => {
    useAuthStore.setState({ mode: 'guest', user: null })
    open()
    expect(screen.getByText('Create an account for reminders')).toBeInTheDocument()
    expect(screen.queryByLabelText('Enable notifications')).not.toBeInTheDocument()
    await userEvent.click(screen.getByText('Enable notifications'))
    expect(await screen.findByText('register page')).toBeInTheDocument()
  })

  it('bases the master switch on an actual push subscription, not the stored preference', async () => {
    vi.spyOn(subscribe, 'hasActivePushSubscription').mockResolvedValue(true)
    open()
    expect(await screen.findByLabelText('Enable notifications')).toHaveAttribute('data-state', 'checked')
    expect(screen.getByText('80% budget alert')).toBeInTheDocument()
  })

  it('actually subscribes to push when the switch is turned on', async () => {
    const subscribeToPush = vi.spyOn(subscribe, 'subscribeToPush').mockResolvedValue({ ok: true })
    open()
    await screen.findByLabelText('Enable notifications')
    await userEvent.click(screen.getByLabelText('Enable notifications'))
    await waitFor(() => expect(subscribeToPush).toHaveBeenCalled())
    expect(await screen.findByText('80% budget alert')).toBeInTheDocument()
  })

  it('reverts the switch when the browser refuses permission', async () => {
    vi.spyOn(subscribe, 'subscribeToPush').mockResolvedValue({ ok: false, reason: 'denied' })
    open()
    await screen.findByLabelText('Enable notifications')
    await userEvent.click(screen.getByLabelText('Enable notifications'))
    await waitFor(() => expect(lastToastMessage()).toMatch(/Allow notifications/))
    expect(screen.getByLabelText('Enable notifications')).toHaveAttribute('data-state', 'unchecked')
    expect(screen.queryByText('80% budget alert')).not.toBeInTheDocument()
  })

  it('unsubscribes from push when the switch is turned off', async () => {
    vi.spyOn(subscribe, 'hasActivePushSubscription').mockResolvedValue(true)
    const unsubscribeFromPush = vi.spyOn(subscribe, 'unsubscribeFromPush').mockResolvedValue({ ok: true })
    open()
    await userEvent.click(await screen.findByLabelText('Enable notifications'))
    await waitFor(() => expect(unsubscribeFromPush).toHaveBeenCalled())
    expect(screen.getByLabelText('Enable notifications')).toHaveAttribute('data-state', 'unchecked')
  })

  it('saves a reminder toggle to the server, and reverts it if that fails', async () => {
    vi.spyOn(subscribe, 'hasActivePushSubscription').mockResolvedValue(true)
    const update = vi.spyOn(meApi, 'updateNotifications').mockRejectedValueOnce(new Error('no')).mockResolvedValueOnce()
    open()
    const toggle = await screen.findByLabelText('Daily logging reminder')
    await userEvent.click(toggle)
    await waitFor(() => expect(update).toHaveBeenCalled())
    await waitFor(() => expect(toggle).toHaveAttribute('data-state', 'checked'))
    expect(lastToastMessage()).toBeTruthy()

    await userEvent.click(toggle)
    await waitFor(() => expect(toggle).toHaveAttribute('data-state', 'unchecked'))
  })

  const oneExpense = {
    title: 'Coffee',
    amount: 300,
    categoryId: 'cat-food',
    occurredAt: '2026-01-01',
    paymentMethod: 'cash' as const,
    isRecurring: false,
  }

  it('pluralizes the expense count in import/export toasts and the export row', async () => {
    useDataStore.getState().addExpenses([oneExpense])
    open()
    expect(screen.getByText(/^1 expense —/)).toBeInTheDocument()
    await userEvent.click(screen.getByText('Export as CSV'))
    expect(lastToastMessage()).toBe('Exported 1 expense')
  })

  it('shows a real server error instead of a generic login guess on export failure', async () => {
    vi.spyOn(exportApi, 'download').mockRejectedValue({
      isAxiosError: true,
      response: { data: { error: { message: 'Too many requests — try again later' } } },
    })
    useDataStore.getState().addExpenses([oneExpense])
    open()
    await userEvent.click(screen.getByText('Export as Excel'))
    await waitFor(() => expect(lastToastMessage()).toBe('Too many requests — try again later'))
  })

  it('offers only an honest local clear for a signed-in account, and keeps resetAll a true wipe for guests', async () => {
    const resetAll = vi.spyOn(useDataStore.getState(), 'resetAll')
    open()
    expect(screen.getByText('Clear this device')).toBeInTheDocument()
    await userEvent.click(screen.getByText('Clear this device'))
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
    await userEvent.click(screen.getByRole('button', { name: 'Clear this device' }))
    expect(resetAll).toHaveBeenCalled()
    expect(await screen.findByText('the dashboard')).toBeInTheDocument()
  })

  it('still offers a true local wipe for a guest', async () => {
    useAuthStore.setState({ mode: 'guest', user: null })
    const resetAll = vi.spyOn(useDataStore.getState(), 'resetAll')
    open()
    expect(screen.getByText('Reset all data')).toBeInTheDocument()
    await userEvent.click(screen.getByText('Reset all data'))
    await userEvent.type(screen.getByLabelText('Type DELETE to confirm'), 'DELETE')
    await userEvent.click(screen.getByRole('button', { name: 'Reset everything' }))
    expect(resetAll).toHaveBeenCalled()
    expect(await screen.findByText('setup page')).toBeInTheDocument()
  })
})
