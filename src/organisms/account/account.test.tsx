import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { meApi } from '@/shared/services/api/endpoints'
import { useAuthStore } from '@/shared/stores/useAuthStore'
import { useDataStore } from '@/shared/stores/useDataStore'
import { ChangePasswordSheet } from './ChangePasswordSheet'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { DeleteAccountSheet } from './DeleteAccountSheet'
import { DevicesSheet } from './DevicesSheet'
import { sessionLabel } from './sessionLabel'

const user = { id: 'u1', email: 'a@b.co', name: 'Alice' }
const inRouter = (node: React.ReactNode) => render(<MemoryRouter>{node}</MemoryRouter>)

describe('account sheets', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
    useAuthStore.setState({ mode: 'authenticated', user: user as never, accessToken: 't', lastUserId: 'u1' })
  })

  it('refuses a short new password without asking the server', async () => {
    const change = vi.spyOn(meApi, 'changePassword').mockResolvedValue()
    inRouter(<ChangePasswordSheet open onOpenChange={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Current password'), 'old-password')
    await userEvent.type(screen.getByLabelText('New password'), 'short')
    await userEvent.click(screen.getByRole('button', { name: 'Change password' }))
    expect(screen.getByRole('alert')).toHaveTextContent('at least 8 characters')
    expect(change).not.toHaveBeenCalled()
  })

  it('signs a connected app out, and never offers that for this device', async () => {
    const end = vi.spyOn(meApi, 'endSession').mockResolvedValue()
    const at = new Date().toISOString()
    vi.spyOn(meApi, 'sessions').mockResolvedValue([
      { id: 's1', deviceName: 'Mozilla', userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Safari/537', lastSeenAt: at, current: true },
      { id: 's2', deviceName: 'Claude connector', userAgent: null, lastSeenAt: at, current: false },
    ])
    inRouter(<DevicesSheet open onOpenChange={vi.fn()} />)
    expect(await screen.findByText('Chrome on Android')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Sign out Chrome on Android' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sign out Claude' }))
    await waitFor(() => expect(screen.queryByText('Claude')).not.toBeInTheDocument())
    expect(end).toHaveBeenCalledWith('s2')
  })

  it('keeps everything when the password is wrong, and clears the device after a deletion', async () => {
    const reset = vi.spyOn(useDataStore.getState(), 'resetAll')
    useSettingsStore.getState().setCategoryBudget('cat-food', 5000)
    const forget = vi.spyOn(useSettingsStore.getState(), 'forgetAccount')
    const remove = vi.spyOn(meApi, 'deleteAccount').mockRejectedValueOnce(new Error('no')).mockResolvedValueOnce()
    inRouter(<DeleteAccountSheet open onOpenChange={vi.fn()} />)
    await userEvent.type(screen.getByLabelText('Your password'), 'secret-1')
    await userEvent.click(screen.getByRole('button', { name: 'Delete account and data' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    expect(useAuthStore.getState().mode).toBe('authenticated')
    expect(reset).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Delete account and data' }))
    await waitFor(() => expect(useAuthStore.getState().mode).toBe('anonymous'))
    expect(remove).toHaveBeenLastCalledWith('secret-1')
    expect(reset).toHaveBeenCalled()
    expect(forget).toHaveBeenCalled()
    expect(useSettingsStore.getState().categoryBudgets).toEqual({})
    expect(useAuthStore.getState().lastUserId).toBeNull()
  })

  it.each([
    ['Mozilla/5.0 (iPhone; CPU iPhone OS 26_4 like Mac OS X) AppleWebKit/605 Version/26 Safari/604', 'Safari on iPhone'],
    ['Mozilla/5.0 (Windows NT 10.0) Chrome/140 Safari/537 Edg/140', 'Edge on Windows'],
    ['', 'Earlier sign-in'],
    ['node', 'Unknown device'],
  ])('names a device from %s', (userAgent, label) => expect(sessionLabel({ userAgent })).toBe(label))
})
