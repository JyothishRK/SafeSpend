import { useMemo, useState } from 'react'
import { Button } from '@/atoms/button'
import { Label } from '@/atoms/label'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { Switch } from '@/atoms/switch'
import { cn } from '@/shared/lib/cn'
import { localDayKey } from '@/shared/lib/dates'
import { formatMoney } from '@/shared/lib/money'
import { markDuplicates, type ImportRow } from '@/shared/lib/csvImport'
import { useDataStore, type ExpenseInput } from '@/shared/stores/useDataStore'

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
  // Compared against the expenses as they were when this file was parsed, so
  // the preview doesn't flip to "all duplicates" the instant the import lands.
  const valid = useMemo(() => {
    const dup = markDuplicates(rows, useDataStore.getState().expenses)
    return rows.flatMap((r, i) => (r.input ? [{ input: r.input, duplicate: dup[i] }] : []))
  }, [rows])
  // Keyed to the parsed file, so a new file starts with the switch off again.
  const [includeFor, setIncludeFor] = useState<ImportRow[] | null>(null)
  const includeDuplicates = includeFor === rows

  const bad = rows.filter((r) => r.errors.length > 0)
  const dupCount = valid.filter((v) => v.duplicate).length
  const toImport = valid.filter((v) => includeDuplicates || !v.duplicate).map((v) => v.input)
  const total = toImport.reduce((s, i) => s + i.amount, 0)
  const allDuplicates = valid.length > 0 && dupCount === valid.length

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Import expenses">
        <div className="pt-2">
          <div className="pb-5">
            <p className="eyebrow truncate">{fileName}</p>
            <p className="num-display mt-2 text-[32px]">Total {formatMoney(total, currency)}</p>
            <p className="tnum mt-2 text-[13px] text-muted-foreground">
              {rows.length} rows · {valid.length} valid · {bad.length} with errors
            </p>
            {dupCount > 0 && (
              <p className="tnum mt-1 text-[13px] text-muted-foreground">
                {dupCount} already in your expenses
              </p>
            )}
          </div>

          {valid.length > 0 && (
            <div className="border-t border-border">
              {valid.slice(0, 5).map(({ input: v, duplicate }, i) => (
                <div
                  key={i}
                  className={cn(
                    'flex min-h-14 items-center justify-between gap-3 border-b border-border py-2',
                    duplicate && 'text-muted-foreground',
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-medium">{v.title}</p>
                    <p className="tnum text-[12px] text-muted-foreground">
                      {localDayKey(v.occurredAt)}
                      {duplicate && ' · Duplicate'}
                    </p>
                  </div>
                  <p className="tnum text-[15px] font-semibold">{formatMoney(v.amount, currency)}</p>
                </div>
              ))}
            </div>
          )}

          {dupCount > 0 && (
            <div className="flex min-h-14 items-center justify-between gap-3 border-b border-border py-2">
              <Label htmlFor="import-duplicates" className="text-[15px] text-foreground">
                Import duplicates too
              </Label>
              <Switch
                id="import-duplicates"
                checked={includeDuplicates}
                onCheckedChange={(on) => setIncludeFor(on ? rows : null)}
              />
            </div>
          )}

          {bad.length > 0 && (
            <div className="space-y-1 pt-4">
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

          {allDuplicates && !includeDuplicates && (
            <p className="pt-4 text-[13px] text-muted-foreground">
              Everything in this file is already in your expenses.
            </p>
          )}

          <Button
            size="lg"
            className="mt-6 w-full"
            disabled={toImport.length === 0}
            onClick={() => onImport(toImport)}
          >
            Import {toImport.length} {toImport.length === 1 ? 'expense' : 'expenses'}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
