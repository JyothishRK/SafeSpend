import { isSameDay, isValid, parseISO } from 'date-fns'
import { FALLBACK_CATEGORY_ID } from '@/constants/categories'
import { defaultPaymentMethod, PAYMENT_METHODS } from '@/constants/payments'
import { localDayKey } from '@/shared/lib/dates'
import { amountProblem, toMinor } from '@/shared/lib/money'
import type { ExpenseInput } from '@/shared/stores/useDataStore'
import type { Category, Expense, PaymentMethod } from '@/types'

/** RFC-4180-ish CSV → rows of cells. Blank lines are dropped. Accepts `,` or `;` separated files. */
export function parseCsv(text: string): string[][] {
  return scan(text).map((r) => r.cells)
}

/**
 * Picks `;` instead of the default `,` when `;` is the separator that splits the
 * header and data lines into a consistent, non-trivial number of columns and `,`
 * is not — the common case for CSV exported from locales that use `,` as the
 * decimal mark. A rough per-line count (not a full quote-aware parse) is enough
 * for this since it only chooses which separator the real scan should use.
 */
function detectSeparator(text: string): ',' | ';' {
  const lines = text
    .replace(/^\uFEFF/, '')
    .split(/\r\n|\r|\n/)
    .filter((l) => l.trim() !== '')
    .slice(0, 6)
  const countOutsideQuotes = (line: string, ch: string) => {
    let count = 0
    let quoted = false
    for (const c of line) {
      if (c === '"') quoted = !quoted
      else if (!quoted && c === ch) count++
    }
    return count
  }
  const isConsistent = (ch: string) => {
    const counts = lines.map((l) => countOutsideQuotes(l, ch))
    return counts.length > 0 && counts[0]! > 0 && counts.every((n) => n === counts[0])
  }
  return !isConsistent(',') && isConsistent(';') ? ';' : ','
}

/** Same as parseCsv but each record also carries its 1-based starting file line. */
function scan(text: string): { cells: string[]; line: number }[] {
  const src = text.replace(/^\uFEFF/, '')
  const delimiter = detectSeparator(src)
  const rows: { cells: string[]; line: number }[] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  let line = 1
  let start = 1
  const endRow = () => {
    row.push(field)
    field = ''
    if (row.some((c) => c.trim() !== '')) rows.push({ cells: row, line: start })
    row = []
    start = line
  }
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else {
        if (ch === '\n') line++
        field += ch
      }
    } else if (ch === '"') quoted = true
    else if (ch === delimiter) {
      row.push(field)
      field = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      line++
      endRow()
    } else field += ch
  }
  if (field !== '' || row.length > 0) endRow()
  return rows
}

export interface ImportRow {
  line: number
  input?: ExpenseInput
  errors: string[]
  raw: { date: string; title: string; amount: string }
}

const norm = (h: string) => h.toLowerCase().replace(/[^a-z]/g, '')

/** Common alternate spellings for a recognised column, checked when the canonical name isn't present. */
const HEADER_SYNONYMS: Record<string, string[]> = {
  title: ['description', 'desc'],
}

/**
 * Parses an amount string that may carry a currency symbol, thousands separators
 * and either a dot or a comma as the decimal mark ("$1,250.00", "€5", "1.250,00").
 * Returns null, instead of 0, when the string isn't a number at all so callers can
 * tell "couldn't parse" apart from "parsed to zero or less".
 */
function parseAmount(raw: string): number | null {
  let s = raw.trim().replace(/[^0-9.,-]/g, '')
  if (!s) return null
  const negative = s.startsWith('-')
  if (negative) s = s.slice(1)
  const commaCount = (s.match(/,/g) ?? []).length
  const dotCount = (s.match(/\./g) ?? []).length
  if (commaCount > 0 && dotCount > 0) {
    // Whichever mark appears last is the decimal separator; the other is a thousands separator.
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '')
  } else if (commaCount > 1) {
    s = s.replace(/,/g, '')
  } else if (commaCount === 1) {
    // A single comma with exactly 3 trailing digits reads as a thousands group ("1,250");
    // otherwise it's the decimal mark ("5,00", "12,5").
    s = s.length - s.indexOf(',') - 1 === 3 ? s.replace(',', '') : s.replace(',', '.')
  }
  const n = Number(s)
  return Number.isFinite(n) ? (negative ? -n : n) : null
}

export function parseExpenseCsv(
  text: string,
  categories: Category[],
  currency: string,
  now = new Date(),
): { rows: ImportRow[]; headerError?: string } {
  const records = scan(text)
  const header = records[0]?.cells
  if (!header) return { rows: [] }
  const idx = new Map<string, number>()
  header.forEach((h, i) => {
    if (!idx.has(norm(h))) idx.set(norm(h), i)
  })
  for (const [canonical, synonyms] of Object.entries(HEADER_SYNONYMS)) {
    if (!idx.has(canonical)) {
      const found = synonyms.find((s) => idx.has(s))
      if (found) idx.set(canonical, idx.get(found)!)
    }
  }
  const missing = ['date', 'amount', 'title'].filter((k) => !idx.has(k))
  if (missing.length) return { rows: [], headerError: `Missing required column(s): ${missing.join(', ')}` }

  const rows = records.slice(1).map(({ cells: rec, line }): ImportRow => {
    const cell = (key: string) => (rec[idx.get(key) ?? -1] ?? '').trim()
    const date = cell('date')
    const title = cell('title').slice(0, 120)
    const amountRaw = cell('amount')
    const errors: string[] = []

    let occurredAt = ''
    const timeRaw = cell('time')
    const hasTime = /^\d{1,2}:\d{2}$/.test(timeRaw)
    const day = parseISO(date)
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isValid(day)) errors.push('Invalid date (use YYYY-MM-DD)')
    else {
      const time = hasTime ? timeRaw.padStart(5, '0') : '12:00'
      let at = parseISO(`${date}T${time}`)
      if (!isValid(at)) at = day
      if (!hasTime && isSameDay(at, now) && at > now) at = now
      if (at > now) errors.push('Future date')
      occurredAt = at.toISOString()
    }

    const amountNum = parseAmount(amountRaw)
    const minor = amountNum === null ? 0 : toMinor(amountNum, currency)
    if (amountNum === null) errors.push("Amount isn't a number")
    else {
      const problem = amountProblem(minor)
      if (problem) errors.push(problem)
    }
    if (!title) errors.push('Missing title')

    const catKey = cell('category').toLowerCase()
    const categoryId =
      categories.find((c) => c.name.toLowerCase() === catKey)?.id ?? FALLBACK_CATEGORY_ID
    const pmKey = cell('paymentmethod').toLowerCase()
    const paymentMethod: PaymentMethod = pmKey
      ? (PAYMENT_METHODS.find((p) => p.value === pmKey || p.label.toLowerCase() === pmKey)?.value ?? 'other')
      : defaultPaymentMethod(currency)

    const row: ImportRow = { line, errors, raw: { date, title, amount: amountRaw } }
    if (errors.length === 0) {
      row.input = {
        amount: minor,
        title,
        categoryId,
        occurredAt,
        note: cell('note').slice(0, 500) || undefined,
        paymentMethod,
        merchant: cell('merchant') || undefined,
        location: cell('location') || undefined,
        isRecurring: false,
      }
    }
    return row
  })
  return { rows }
}

const dupKey = (e: Pick<Expense, 'occurredAt' | 'amount' | 'title'>) =>
  `${localDayKey(e.occurredAt)}|${e.amount}|${e.title.trim().replace(/\s+/g, ' ').toLowerCase()}`

/**
 * Parallel to `rows`: true where a valid row matches an existing expense on
 * local calendar day, amount and normalised title. Rows are only ever compared
 * against `existing`, never against each other, so two identical rows in a
 * fresh file both import, and every copy of an already-imported row is flagged.
 */
export function markDuplicates(
  rows: ImportRow[],
  existing: Pick<Expense, 'occurredAt' | 'amount' | 'title'>[],
): boolean[] {
  const seen = new Set(existing.map(dupKey))
  return rows.map((r) => Boolean(r.input && seen.has(dupKey(r.input))))
}
