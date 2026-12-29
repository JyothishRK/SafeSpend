import { describe, expect, it } from 'vitest'
import { catNameMap, expensesToPdf } from './exportFormats.js'

const categories = [{ id: 'cat-food', name: 'Food' }]

const expenseWith = (title: string, note: string | null = null) => ({
  occurredAt: new Date('2026-06-01T12:00:00Z'),
  title,
  amount: 500,
  mils: 0,
  paymentMethod: 'upi',
  merchant: null,
  location: null,
  note,
  categoryId: 'cat-food',
})

describe('expensesToPdf', () => {
  it('produces a well-formed PDF for a plain-ASCII title', async () => {
    const buf = await expensesToPdf([expenseWith('Lunch')], catNameMap(categories), 'UTC', 'INR')
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    expect(buf.length).toBeGreaterThan(0)
  })

  it('does not throw for a title mixing a non-Latin script and an emoji, and embeds the bundled font', async () => {
    const buf = await expensesToPdf(
      [expenseWith('नमस्ते 🍜 lunch', 'Привет мир')],
      catNameMap(categories),
      'UTC',
      'INR',
    )
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-')
    // The bundled FreeSans font (not PDFKit's Latin-only built-in Helvetica) is embedded in the PDF,
    // which is what lets the Devanagari and Cyrillic glyphs render instead of garbling.
    expect(buf.toString('latin1')).toContain('FreeSans')
  })

  it('handles an empty expense list', async () => {
    const buf = await expensesToPdf([], catNameMap(categories), 'UTC', 'INR')
    expect(buf.subarray(0, 5).toString('ascii')).toBe('%PDF-')
  })
})
