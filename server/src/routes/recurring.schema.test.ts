import { describe, expect, it, vi } from 'vitest'

vi.mock('../lib/prisma.js', () => ({ prisma: {} }))
vi.mock('../lib/settings.js', () => ({ settingsOf: vi.fn() }))
vi.mock('../middleware/auth.js', () => ({ requireAuth: (_q: unknown, _r: unknown, n: () => void) => n() }))

import { ruleBody, rulePatch } from './recurring.js'

describe('recurring rule input', () => {
  it('repeats every time unless told otherwise', () => {
    const rule = { amount: 100, title: 'Rent', categoryId: 'bills', paymentMethod: 'upi', frequency: 'monthly' }
    expect(ruleBody.parse(rule).interval).toBe(1)
  })

  it('leaves the interval alone when an edit does not name it', () => {
    expect(rulePatch.parse({ title: 'New rent' })).toEqual({ title: 'New rent' })
  })

  it('rejects a control character in the title', () => {
    const rule = {
      amount: 100,
      title: 'Rent\u0000',
      categoryId: 'bills',
      paymentMethod: 'upi',
      frequency: 'monthly',
    }
    expect(ruleBody.safeParse(rule).success).toBe(false)
  })
})
