import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let m: typeof import('./maintenance')
const answer = (body: string, status = 200) => vi.mocked(fetch).mockImplementation(() => Promise.resolve(new Response(body, { status })))

beforeEach(async () => {
  vi.resetModules()
  vi.stubGlobal('fetch', vi.fn())
  m = await import('./maintenance')
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('checkMaintenance', () => {
  it('follows status.json, past every cache, and tells about each change once', async () => {
    const heard = vi.fn()
    m.subscribeMaintenance(heard)
    answer('{"maintenance":true}')
    await m.checkMaintenance()
    await m.checkMaintenance()
    expect(m.isMaintenance()).toBe(true)
    expect(heard).toHaveBeenCalledTimes(1)
    expect(fetch).toHaveBeenCalledWith('/status.json', expect.objectContaining({ cache: 'no-store' }))

    answer('{"maintenance":false}')
    await m.checkMaintenance()
    expect(m.isMaintenance()).toBe(false)
    expect(heard).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['a page instead of JSON', '<!doctype html>', 200],
    ['an error', '{"maintenance":false}', 500],
    ['another shape', '{"maintenance":"no"}', 200],
    ['null', 'null', 200],
  ])('keeps the last answer on %s', async (_name, body, status) => {
    answer('{"maintenance":true}')
    await m.checkMaintenance()
    answer(body, status)
    await m.checkMaintenance()
    expect(m.isMaintenance()).toBe(true)
  })

  it('stays off when the first request fails', async () => {
    vi.mocked(fetch).mockRejectedValue(new TypeError('offline'))
    await m.checkMaintenance()
    expect(m.isMaintenance()).toBe(false)
  })
})

it('asks each minute only during maintenance, until it is over', async () => {
  vi.useFakeTimers()
  answer('{"maintenance":true}')
  const stop = m.watchMaintenance()
  await vi.advanceTimersByTimeAsync(0)
  expect(m.isMaintenance()).toBe(true)
  answer('{"maintenance":false}')
  await vi.advanceTimersByTimeAsync(60_000)
  expect(m.isMaintenance()).toBe(false)
  const calls = vi.mocked(fetch).mock.calls.length
  await vi.advanceTimersByTimeAsync(600_000)
  expect(fetch).toHaveBeenCalledTimes(calls)
  stop()
})
