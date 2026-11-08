import { Button } from '@/atoms/button'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { localDayKey } from '@/shared/lib/dates'
import { formatMoney } from '@/shared/lib/money'
import type { ImportRow } from '@/shared/lib/csvImport'
import type { ExpenseInput } from '@/shared/stores/useDataStore'

interface ImportExpensesSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  fileName: string
  rows: ImportRow[]
  currency: string
  onImport: (inputs: ExpenseInput[]) => void
}

export function ImportExpensesSheet({
  open,
  onOpenChange,
  fileName,
  rows,
  currency,
  onImport,
}: ImportExpensesSheetProps) {
  const valid = rows.flatMap((r) => (r.input ? [r.input] : []))
  const bad = rows.filter((r) => r.errors.length > 0)
  const total = valid.reduce((s, i) => s + i.amount, 0)

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Import expenses">
        <div className="space-y-5 pt-2">
          <div>
            <p className="truncate text-[13px] text-muted-foreground">{fileName}</p>
            <p className="text-[14px] font-medium">
              {rows.length} rows · {valid.length} valid · {bad.length} with errors
            </p>
            <p className="tnum text-[13px] text-muted-foreground">
              Total {formatMoney(total, currency)}
            </p>
          </div>

          {valid.length > 0 && (
            <div className="space-y-2">
              {valid.slice(0, 5).map((v, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between gap-3 rounded-xl bg-muted/50 px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[13px] font-medium">{v.title}</p>
                    <p className="text-[12px] text-muted-foreground">{localDayKey(v.occurredAt)}</p>
                  </div>
                  <p className="tnum text-[13px] font-semibold">{formatMoney(v.amount, currency)}</p>
                </div>
              ))}
            </div>
          )}

          {bad.length > 0 && (
            <div className="space-y-1">
              {bad.slice(0, 20).map((r) => (
                <p key={r.line} className="text-[12px] text-destructive">
                  Row {r.line}: {r.errors.join(', ')}
                </p>
              ))}
              {bad.length > 20 && (
                <p className="text-[12px] text-muted-foreground">+{bad.length - 20} more</p>
              )}
            </div>
          )}

          <Button
            size="lg"
            className="w-full"
            disabled={valid.length === 0}
            onClick={() => onImport(valid)}
          >
            Import {valid.length} {valid.length === 1 ? 'expense' : 'expenses'}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
