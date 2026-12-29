import { format, parseISO } from 'date-fns'
import { paymentLabel } from '@/constants/payments'
import { hasThreeDecimals } from '@/shared/lib/money'
import type { Category, Expense } from '@/types'

// A leading = + - @ would run as a formula in a spreadsheet, so it gets a ' in front.
const plain = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v)
const esc = (v: string) => (/[",\r\n]/.test(v) ? `"${plain(v).replace(/"/g, '""')}"` : plain(v))

export function expensesToCsv(expenses: Expense[], categories: Category[], currency: string): string {
  const catName = new Map(categories.map((c) => [c.id, c.name]))
  const header = 'Date,Time,Title,Category,Amount,Payment Method,Merchant,Location,Note'
  const rows = expenses.map((e) => {
    const d = parseISO(e.occurredAt)
    return [
      format(d, 'yyyy-MM-dd'),
      format(d, 'HH:mm'),
      esc(e.title),
      esc(catName.get(e.categoryId) ?? 'Others'),
      (e.amount / 100).toFixed(hasThreeDecimals(currency) ? 3 : 2),
      paymentLabel(e.paymentMethod),
      esc(e.merchant ?? ''),
      esc(e.location ?? ''),
      esc(e.note ?? ''),
    ].join(',')
  })
  return [header, ...rows].join('\n')
}

export function downloadFile(content: string, filename: string, mime = 'text/csv') {
  const blob = new Blob([content], { type: `${mime};charset=utf-8` })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
