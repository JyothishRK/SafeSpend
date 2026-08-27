import { ChevronLeft, Plus, Shapes } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CategoryIcon } from '@/molecules/CategoryIcon'
import { EmptyState } from '@/molecules/EmptyState'
import { PageHeader } from '@/molecules/PageHeader'
import { Button } from '@/atoms/button'
import { FALLBACK_CATEGORY_ID } from '@/constants/categories'
import { isExpenseInMonth } from '@/shared/lib/dates'
import { formatMoney } from '@/shared/lib/money'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import type { Category } from '@/types'
import { CategoryFormSheet } from '@/organisms/categories/CategoryFormSheet'

export default function CategoriesPage() {
  const categories = useDataStore((s) => s.categories)
  const expenses = useDataStore((s) => s.expenses)
  const currency = useSettingsStore((s) => s.currency)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<Category | undefined>()
  const navigate = useNavigate()

  const monthTotals = useMemo(() => {
    const now = new Date()
    const totals = new Map<string, { total: number; count: number }>()
    for (const e of expenses) {
      if (!isExpenseInMonth(e.occurredAt, now)) continue
      const t = totals.get(e.categoryId) ?? { total: 0, count: 0 }
      totals.set(e.categoryId, { total: t.total + e.amount, count: t.count + 1 })
    }
    return totals
  }, [expenses])

  const sorted = categories.slice().sort((a, b) => a.sortOrder - b.sortOrder)

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Back"
          className="-ml-2 flex size-11 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
        >
          <ChevronLeft className="size-5" />
        </button>
        <PageHeader
          title="Categories"
          subtitle={`${categories.length} categories`}
          className="flex-1"
          action={
            <Button
              size="sm"
              onClick={() => {
                setEditing(undefined)
                setFormOpen(true)
              }}
            >
              <Plus /> New
            </Button>
          }
        />
      </div>

      {sorted.length === 0 ? (
        <EmptyState
          icon={Shapes}
          title="No categories yet"
          description="Create categories to organize your spending."
          action={
            <Button onClick={() => setFormOpen(true)}>
              <Plus /> Create category
            </Button>
          }
        />
      ) : (
        <div className="space-y-2.5">
          {sorted.map((c) => {
            const t = monthTotals.get(c.id)
            return (
              <button
                key={c.id}
                onClick={() => {
                  setEditing(c)
                  setFormOpen(true)
                }}
                className="flex w-full items-center gap-3 rounded-card border border-border/60 bg-card p-3.5 text-left shadow-soft transition-transform active:scale-[0.99]"
              >
                <CategoryIcon category={c} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[15px] font-medium">{c.name}</span>
                  <span className="block text-[12px] text-muted-foreground">
                    {t ? `${t.count} ${t.count === 1 ? 'expense' : 'expenses'} this month` : 'No expenses this month'}
                  </span>
                </span>
                {t && (
                  <span className="tnum text-[14px] font-semibold">
                    {formatMoney(t.total, currency)}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      )}

      <CategoryFormSheet
        open={formOpen}
        onOpenChange={setFormOpen}
        category={editing}
        canDelete={editing && editing.id !== FALLBACK_CATEGORY_ID}
      />
    </div>
  )
}
