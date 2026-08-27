import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useServerWaking } from './useServerWaking'

// client.ts flips its internal `isWaking` flag only from inside axios
// interceptors (no exported setter), so we mock the module boundary the hook
// actually depends on and drive it through that — real subscribe/unsubscribe
// wiring, without needing a live cold-boot request.
const listeners = new Set<() => void>()
let snapshot = false

vi.mock('@/shared/services/api/client', () => ({
  subscribeServerWaking: (cb: () => void) => {
    listeners.add(cb)
    return () => listeners.delete(cb)
  },
  getServerWakingSnapshot: () => snapshot,
}))

describe('useServerWaking', () => {
  beforeEach(() => {
    listeners.clear()
    snapshot = false
  })

  it('returns false initially', () => {
    const { result } = renderHook(() => useServerWaking())
    expect(result.current).toBe(false)
  })

  it('updates when the underlying snapshot changes', () => {
    const { result } = renderHook(() => useServerWaking())
    act(() => {
      snapshot = true
      listeners.forEach((cb) => cb())
    })
    expect(result.current).toBe(true)
  })

  it('unsubscribes on unmount', () => {
    const { unmount } = renderHook(() => useServerWaking())
    expect(listeners.size).toBe(1)
    unmount()
    expect(listeners.size).toBe(0)
  })
})
