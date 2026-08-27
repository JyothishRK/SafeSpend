import { format, parseISO } from 'date-fns'
import { paymentLabel } from '@/constants/payments'
import type { Category, Expense } from '@/types'

const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)

export function expensesToCsv(expenses: Expense[], categories: Category[]): string {
  const catName = new Map(categories.map((c) => [c.id, c.name]))
  const header = 'Date,Time,Title,Category,Amount,Payment Method,Merchant,Location,Note'
  const rows = expenses.map((e) => {
    const d = parseISO(e.occurredAt)
    return [
      format(d, 'yyyy-MM-dd'),
      format(d, 'HH:mm'),
      esc(e.title),
      esc(catName.get(e.categoryId) ?? 'Others'),
      (e.amount / 100).toFixed(2),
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
