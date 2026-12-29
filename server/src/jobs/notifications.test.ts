import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma, sendPush } = vi.hoisted(() => ({
  prisma: {
    notificationSettings: { findMany: vi.fn(), update: vi.fn() },
    budget: { findUnique: vi.fn(), findFirst: vi.fn() },
    expense: { findMany: vi.fn(), count: vi.fn() },
  },
  sendPush: vi.fn(),
}))
vi.mock('../env.js', () => ({ env: { timeZone: 'Asia/Kolkata' } }))
vi.mock('../lib/prisma.js', () => ({ prisma }))
vi.mock('../lib/push.js', () => ({ isPushEnabled: () => true, sendPush }))

const { sendDailyReminders, sendMorningDigests, sendThresholdAlerts } = await import('./notifications.js')

const person = (timeZone: string | null, currency: string, more = {}) => ({
  userId: 'u1',
  pushSubscription: '{}',
  morningDigest: true,
  dailyReminder: true,
  threshold80: true,
  lastMorningAt: null,
  lastReminderAt: null,
  user: { timeZone, currency },
  ...more,
})

describe('notifications', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.clearAllMocks()
    sendPush.mockResolvedValue(true)
    prisma.budget.findUnique.mockResolvedValue({ amount: 310_000 })
    prisma.budget.findFirst.mockResolvedValue(null)
    prisma.expense.findMany.mockResolvedValue([])
    prisma.expense.count.mockResolvedValue(0)
  })
  afterEach(() => vi.useRealTimers())

  it('sends the morning digest at 8 where the person is, once, in their currency', async () => {
    prisma.notificationSettings.findMany.mockResolvedValue([person('America/New_York', 'USD')])
    // A dollar spent the day before "today" gives real spending history to pace against.
    prisma.expense.findMany.mockResolvedValue([{ amount: 100, occurredAt: new Date('2027-01-18T12:00:00Z') }])
    vi.setSystemTime('2027-01-19T08:00:00Z') // 3:00 in New York
    await sendMorningDigests()
    expect(sendPush).not.toHaveBeenCalled()

    vi.setSystemTime('2027-01-19T13:00:00Z')
    await sendMorningDigests()
    expect(sendPush.mock.calls[0]![1].body).toBe('Safe to spend today: $238.46. Savings so far: $1,799.')

    prisma.notificationSettings.findMany.mockResolvedValue([person('America/New_York', 'USD', { lastMorningAt: new Date() })])
    vi.setSystemTime('2027-01-19T13:30:00Z')
    await sendMorningDigests()
    expect(sendPush).toHaveBeenCalledTimes(1)
  })

  it('omits the savings line from the morning digest when there is no spending history before today', async () => {
    prisma.notificationSettings.findMany.mockResolvedValue([person('America/New_York', 'USD')])
    prisma.expense.findMany.mockResolvedValue([])
    vi.setSystemTime('2027-01-19T13:00:00Z')
    await sendMorningDigests()
    expect(sendPush.mock.calls[0]![1].body).toBe('Safe to spend today: $238.46.')
  })

  it('goes on after a person whose notification fails', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {})
    prisma.notificationSettings.findMany.mockResolvedValue([person(null, '???'), person(null, 'INR')])
    vi.setSystemTime('2027-01-19T02:30:00Z') // 8:00 in India
    await sendMorningDigests()
    expect(sendPush).toHaveBeenCalledTimes(1)
    expect(log).toHaveBeenCalledTimes(1)
  })

  it('uses the default time zone for an account without one', async () => {
    prisma.notificationSettings.findMany.mockResolvedValue([person(null, 'INR')])
    vi.setSystemTime('2027-01-19T14:30:00Z') // 20:00 in India
    await sendDailyReminders()
    expect(sendPush).toHaveBeenCalledTimes(1)
    expect(prisma.expense.count.mock.calls[0]![0].where.occurredAt.gte.toISOString()).toBe('2027-01-18T18:30:00.000Z')
  })

  it('carries last month\'s budget into a new month for the morning digest', async () => {
    // No row for January yet: December\'s 3,100 holds, as it does in the app.
    prisma.budget.findUnique.mockResolvedValue(null)
    prisma.budget.findFirst.mockResolvedValue({ amount: 310_000, mils: 0, month: '2026-12' })
    prisma.notificationSettings.findMany.mockResolvedValue([person('America/New_York', 'USD')])
    prisma.expense.findMany.mockResolvedValue([{ amount: 288_300, mils: 0, occurredAt: new Date('2027-01-05T12:00:00Z') }])
    vi.setSystemTime('2027-01-19T13:00:00Z') // 8:00 in New York
    await sendMorningDigests()
    expect(prisma.budget.findFirst.mock.calls[0]![0].where).toEqual({ userId: 'u1', month: { lt: '2027-01' } })
    // 93% used: $217 left over the 13 days from the 19th is $16.69 a day, not a zero limit.
    expect(sendPush.mock.calls[0]![1].body).toBe('Safe to spend today: $16.69. Savings so far: -$1,083.')
  })

  it('sends no morning digest when no budget has ever been set', async () => {
    prisma.budget.findUnique.mockResolvedValue(null)
    prisma.notificationSettings.findMany.mockResolvedValue([person('America/New_York', 'USD')])
    vi.setSystemTime('2027-01-19T13:00:00Z')
    await sendMorningDigests()
    expect(sendPush).not.toHaveBeenCalled()
    expect(prisma.notificationSettings.update).not.toHaveBeenCalled()
  })

  it('alerts on a carried-over budget that is past 90%', async () => {
    prisma.budget.findUnique.mockResolvedValue(null)
    prisma.budget.findFirst.mockResolvedValue({ amount: 310_000, mils: 0, month: '2026-12' })
    prisma.notificationSettings.findMany.mockResolvedValue([person('America/New_York', 'USD', { threshold90: true })])
    prisma.expense.findMany.mockResolvedValue([{ amount: 288_300, mils: 0 }])
    vi.setSystemTime('2027-01-19T13:00:00Z')
    await sendThresholdAlerts()
    expect(sendPush).toHaveBeenCalledTimes(1)
    expect(sendPush.mock.calls[0]![1].body).toBe('90% of budget used — $2,883 of $3,100 this month.')
  })

  it('sends no threshold alert when no budget exists at all', async () => {
    prisma.budget.findUnique.mockResolvedValue(null)
    prisma.notificationSettings.findMany.mockResolvedValue([person('America/New_York', 'USD')])
    prisma.expense.findMany.mockResolvedValue([{ amount: 999_900, mils: 0 }])
    vi.setSystemTime('2027-01-19T13:00:00Z')
    await sendThresholdAlerts()
    expect(sendPush).not.toHaveBeenCalled()
  })

  it('counts the month of the budget by the person\'s calendar', async () => {
    prisma.notificationSettings.findMany.mockResolvedValue([person('America/Los_Angeles', 'USD')])
    prisma.expense.findMany.mockResolvedValue([{ amount: 263_500 }])
    vi.setSystemTime('2027-02-01T05:00:00Z') // still 31 January there
    await sendThresholdAlerts()
    expect(prisma.budget.findUnique.mock.calls[0]![0].where.userId_month.month).toBe('2027-01')
    expect(sendPush.mock.calls[0]![1].body).toBe('80% of budget used — $2,635 of $3,100 this month.')
  })
})
