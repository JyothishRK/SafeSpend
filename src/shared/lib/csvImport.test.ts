import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/constants/categories'
import { expensesToCsv } from '@/pages/profile/lib/csv'
import type { Expense } from '@/types'
import { parseCsv, parseExpenseCsv } from './csvImport'

const now = new Date('2026-06-15T10:00:00')
const parse = (t: string) => parseExpenseCsv(t, DEFAULT_CATEGORIES, now)

describe('parseCsv', () => {
  it('parses simple, quoted comma, escaped quote and newline in quotes', () => {
    expect(parseCsv('a,b\n1,2')).toEqual([['a', 'b'], ['1', '2']])
    expect(parseCsv('"a,b",c')).toEqual([['a,b', 'c']])
    expect(parseCsv('"say ""hi""",x')).toEqual([['say "hi"', 'x']])
    expect(parseCsv('"l1\nl2",x')).toEqual([['l1\nl2', 'x']])
  })
  it('handles CRLF, CR, BOM, trailing newline and blank lines', () => {
    expect(parseCsv('a,b\r\n1,2\r\n')).toEqual([['a', 'b'], ['1', '2']])
    expect(parseCsv('a\r1')).toEqual([['a'], ['1']])
    expect(parseCsv('﻿a,b\n\n\n1,2\n\n')).toEqual([['a', 'b'], ['1', '2']])
  })
})

describe('parseExpenseCsv', () => {
  it('applies defaults with a minimal header', () => {
    const { rows } = parse('date,amount,title\n2026-06-01,"451.5",Lunch')
    expect(rows[0]?.input).toMatchObject({
      amount: 45150,
      title: 'Lunch',
      paymentMethod: 'upi',
      categoryId: 'cat-others',
      isRecurring: false,
    })
    expect(rows[0]?.line).toBe(2)
  })

  it('round-trips expensesToCsv output', () => {
    const e: Expense = {
      id: '1',
      title: 'Dinner, out',
      amount: 12345,
      categoryId: 'cat-food',
      occurredAt: new Date('2026-06-02T19:30:00').toISOString(),
      paymentMethod: 'netbanking',
      merchant: 'Cafe',
      location: 'Pune',
      note: 'with "friends"',
      isRecurring: false,
      createdAt: '',
      updatedAt: '',
    }
    const csv = expensesToCsv([e], DEFAULT_CATEGORIES).replace(',Food,', ',fOOD,')
    const { rows } = parse(csv)
    expect(rows[0]?.errors).toEqual([])
    expect(rows[0]?.input).toMatchObject({
      title: 'Dinner, out',
      amount: 12345,
      categoryId: 'cat-food',
      paymentMethod: 'netbanking',
      merchant: 'Cafe',
      location: 'Pune',
      note: 'with "friends"',
    })
    expect(new Date(rows[0]!.input!.occurredAt).getHours()).toBe(19)
  })

  it('reports row errors', () => {
    const { rows } = parse(
      'date,amount,title\n2026/01/02,5,A\n2026-06-16,5,B\n2026-06-01,0,C\n2026-06-01,-5,D\n2026-06-01,5,\n2026-06-01,0.001,E',
    )
    expect(rows.map((r) => r.errors[0])).toEqual([
      'Invalid date (use YYYY-MM-DD)',
      'Future date',
      'Amount must be greater than 0',
      'Amount must be greater than 0',
      'Missing title',
      'Amount must be greater than 0',
    ])
    expect(rows.every((r) => !r.input)).toBe(true)
  })

  it('reports a missing column', () => {
    expect(parse('date,title\n2026-06-01,A').headerError).toBe('Missing required column(s): amount')
  })
})
