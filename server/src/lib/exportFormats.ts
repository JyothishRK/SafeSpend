import ExcelJS from 'exceljs'
import PDFDocument from 'pdfkit'
import { majorText, toMajor } from './amount.js'
import { exact } from './storedAmount.js'
import { dayKey, timeOf } from './zonedTime.js'

interface ExportExpense {
  occurredAt: Date
  title: string
  amount: number
  mils: number
  paymentMethod: string
  merchant: string | null
  location: string | null
  note: string | null
  categoryId: string
}

// Neutralize leading =, +, -, @ (and tab/CR) so spreadsheet apps don't treat the value as a formula.
const neutralizeFormula = (v: string) => (/^[=+\-@\t\r]/.test(v) ? `'${v}` : v)

const esc = (v: string) => {
  const safe = neutralizeFormula(v)
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export function expensesToCsv(rows: ExportExpense[], catName: Map<string, string>, zone: string, currency: string): string {
  const header = 'Date,Time,Title,Category,Amount,Payment Method,Merchant,Location,Note'
  const lines = rows.map((e) =>
    [
      dayKey(e.occurredAt, zone),
      timeOf(e.occurredAt, zone),
      esc(e.title),
      esc(catName.get(e.categoryId) ?? 'Others'),
      majorText(exact(e), currency),
      esc(e.paymentMethod),
      esc(e.merchant ?? ''),
      esc(e.location ?? ''),
      esc(e.note ?? ''),
    ].join(','),
  )
  return [header, ...lines].join('\n')
}

export async function expensesToXlsx(rows: ExportExpense[], catName: Map<string, string>, zone: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook()
  const ws = wb.addWorksheet('Expenses')
  ws.columns = [
    { header: 'Date', key: 'date', width: 12 },
    { header: 'Time', key: 'time', width: 8 },
    { header: 'Title', key: 'title', width: 24 },
    { header: 'Category', key: 'category', width: 16 },
    { header: 'Amount', key: 'amount', width: 12 },
    { header: 'Payment', key: 'payment', width: 12 },
    { header: 'Merchant', key: 'merchant', width: 18 },
    { header: 'Location', key: 'location', width: 18 },
    { header: 'Note', key: 'note', width: 24 },
  ]
  ws.getRow(1).font = { bold: true }
  for (const e of rows) {
    ws.addRow({
      date: dayKey(e.occurredAt, zone),
      time: timeOf(e.occurredAt, zone),
      title: neutralizeFormula(e.title),
      category: neutralizeFormula(catName.get(e.categoryId) ?? 'Others'),
      amount: toMajor(exact(e)),
      payment: neutralizeFormula(e.paymentMethod),
      merchant: neutralizeFormula(e.merchant ?? ''),
      location: neutralizeFormula(e.location ?? ''),
      note: neutralizeFormula(e.note ?? ''),
    })
  }
  const buf = await wb.xlsx.writeBuffer()
  return Buffer.from(buf)
}

export function expensesToPdf(
  rows: ExportExpense[],
  catName: Map<string, string>,
  zone: string,
  currency: string,
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 40, size: 'A4' })
    const chunks: Buffer[] = []
    doc.on('data', (c) => chunks.push(c as Buffer))
    doc.on('end', () => resolve(Buffer.concat(chunks)))
    doc.on('error', reject)

    doc.fontSize(18).text('SafeSpend Expense Export', { align: 'center' })
    doc.moveDown()
    doc.fontSize(10).fillColor('#666').text(`Generated ${dayKey(new Date(), zone)}`, { align: 'center' })
    doc.moveDown(1.5)
    doc.fillColor('#000')

    for (const e of rows) {
      // The code and not the symbol: the PDF's built-in font has no ₹ and few others.
      const date = dayKey(e.occurredAt, zone)
      const amount = majorText(exact(e), currency)
      const cat = catName.get(e.categoryId) ?? 'Others'
      doc.fontSize(11).font('Helvetica-Bold').text(`${date}  ${currency} ${amount}  ${e.title}`)
      doc.font('Helvetica').fontSize(9).fillColor('#444')
      doc.text(`${cat} · ${e.paymentMethod}${e.merchant ? ` · ${e.merchant}` : ''}`)
      if (e.note) doc.text(e.note)
      doc.moveDown(0.6)
      doc.fillColor('#000')
    }

    if (rows.length === 0) doc.text('No expenses in this range.')
    doc.end()
  })
}

export function catNameMap(categories: { id: string; name: string }[]): Map<string, string> {
  return new Map(categories.map((c) => [c.id, c.name]))
}
