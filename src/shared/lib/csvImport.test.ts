import { describe, expect, it } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/constants/categories'
import { expensesToCsv } from '@/pages/profile/lib/csv'
import type { Expense } from '@/types'
import { markDuplicates, parseCsv, parseExpenseCsv } from './csvImport'

const now = new Date('2026-06-15T10:00:00')
const parse = (t: string) => parseExpenseCsv(t, DEFAULT_CATEGORIES, 'INR', now)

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
  it('takes a missing payment method for card outside India', () => {
    const csv = 'Date,Amount,Title\n2026-01-05,5,Coffee'
    expect(parseExpenseCsv(csv, DEFAULT_CATEGORIES, 'USD', now).rows[0]?.input?.paymentMethod).toBe('card')
    expect(parse(csv).rows[0]?.input?.paymentMethod).toBe('upi')
  })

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
    const csv = expensesToCsv([e], DEFAULT_CATEGORIES, 'INR').replace(',Food,', ',fOOD,')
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

  it('accepts a semicolon-separated file', () => {
    const { rows } = parse('date;amount;title\n2026-06-01;451.5;Lunch')
    expect(rows[0]?.input).toMatchObject({ amount: 45150, title: 'Lunch' })
  })

  it('accepts a quoted comma amount in a semicolon-separated file', () => {
    const { rows } = parse('date;amount;title\n2026-06-01;"1,250.00";Rent')
    expect(rows[0]?.input).toMatchObject({ amount: 125000, title: 'Rent' })
  })

  it('accepts "Description" as a synonym for the title column', () => {
    const { rows } = parse('date,amount,Description\n2026-06-01,5,Coffee')
    expect(rows[0]?.input).toMatchObject({ title: 'Coffee' })
  })

  it('prefers the actual title column over Description when both are present', () => {
    const { rows } = parse('date,amount,title,Description\n2026-06-01,5,Coffee,Something else')
    expect(rows[0]?.input).toMatchObject({ title: 'Coffee' })
  })

  it('parses amounts with currency symbols and thousands separators', () => {
    const { rows } = parse('date,amount,title\n2026-06-01,"$1,250.00",Rent\n2026-06-01,€5,Snack')
    expect(rows[0]?.input?.amount).toBe(125000)
    expect(rows[1]?.input?.amount).toBe(500)
  })

  it('parses European-style decimal-comma amounts', () => {
    const { rows } = parse('date,amount,title\n2026-06-01,"1.250,00",Rent\n2026-06-01,"5,00",Snack')
    expect(rows[0]?.input?.amount).toBe(125000)
    expect(rows[1]?.input?.amount).toBe(500)
  })

  it("reports \"Amount isn't a number\" for text that can't be parsed at all", () => {
    const { rows } = parse('date,amount,title\n2026-06-01,not-a-number,Coffee')
    expect(rows[0]?.errors).toEqual(["Amount isn't a number"])
  })
})

describe('markDuplicates', () => {
  const at = (local: string) => new Date(local).toISOString()
  const existing = [{ title: 'Morning Coffee', amount: 15000, occurredAt: at('2026-06-01T08:15:00') }]
  const mark = (body: string, ex = existing) =>
    markDuplicates(parse(`date,amount,title\n${body}`).rows, ex)

  it('matches on local day, amount and title, ignoring time of day', () => {
    expect(mark('2026-06-01,150,Morning Coffee')).toEqual([true])
  })

  it('ignores case and surrounding or repeated whitespace in the title', () => {
    expect(mark('2026-06-01,150,"  morning   COFFEE "')).toEqual([true])
  })

  it('does not match a different day, amount or title', () => {
    expect(
      mark('2026-06-02,150,Morning Coffee\n2026-06-01,151,Morning Coffee\n2026-06-01,150,Coffee'),
    ).toEqual([false, false, false])
  })

  it('buckets by the local calendar day, not the UTC date', () => {
    const late = [{ title: 'Cab', amount: 5000, occurredAt: at('2026-06-01T23:50:00') }]
    const early = [{ title: 'Cab', amount: 5000, occurredAt: at('2026-06-01T00:10:00') }]
    expect(mark('2026-06-01,50,Cab', late)).toEqual([true])
    expect(mark('2026-06-01,50,Cab', early)).toEqual([true])
  })

  it('never flags identical rows in a fresh file against each other', () => {
    expect(mark('2026-06-03,150,Coffee\n2026-06-03,150,Coffee', [])).toEqual([false, false])
  })

  it('flags every identical row once the first one is already an expense', () => {
    expect(
      mark('2026-06-01,150,Morning Coffee\n2026-06-01,150,morning coffee\n2026-06-03,150,Tea'),
    ).toEqual([true, true, false])
  })

  it('never flags rows with errors', () => {
    expect(mark('2026-06-01,150,')).toEqual([false])
  })
})
