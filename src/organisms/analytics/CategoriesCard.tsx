import { Link } from 'react-router-dom'
import { CategoryIcon } from '@/molecules/CategoryIcon'
import { cn } from '@/shared/lib/cn'
import type { CategoryBudgetProgress } from '@/shared/lib/categoryBudgets'
import { formatMoney } from '@/shared/lib/money'
import type { Category } from '@/types'

export interface CategorySlice {
  category?: Category
  /** Minor units spent in the reference month. */
  total: number
  /** 0..1 share of the month's spend. */
  share: number
  /** Present when the category has a monthly limit; the row then tracks it. */
  budget?: Pick<CategoryBudgetProgress, 'limit' | 'ratio' | 'status'>
}

const BUDGET_FILL = { under: 'bg-primary', warning: 'bg-warning', over: 'bg-destructive' } as const

interface CategoriesCardProps {
  /** Already sorted, already trimmed to the few worth showing. */
  items: CategorySlice[]
  currency: string
  onSelect: (categoryId?: string) => void
  className?: string
}

/** Where the money actually went — each row drills into a filtered search. */
export function CategoriesCard({ items, currency, onSelect, className }: CategoriesCardProps) {
  // Bars scale to the largest slice so the top row always fills the track.
  const peak = Math.max(0, ...items.map((c) => c.share))

  return (
    <section className={cn('flex flex-col px-1', className)}>
      <div className="flex items-center justify-between border-b border-border pb-2">
        <span className="eyebrow">Categories</span>
        <Link
          to="/categories"
          className="rounded-sm text-[12px] font-medium text-primary outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          All
        </Link>
      </div>

      {items.length === 0 ? (
        <p className="py-3 text-[13px] text-muted-foreground">Nothing spent yet.</p>
      ) : (
        <div>
          {items.map((c, i) => (
            <button
              type="button"
              key={c.category?.id ?? 'others'}
              onClick={() => onSelect(c.category?.id)}
              disabled={!c.category?.id}
              className="flex w-full items-center gap-3 rounded-lg border-b border-border py-3 text-left outline-none transition-opacity enabled:active:opacity-70 disabled:cursor-default focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CategoryIcon category={c.category} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[14px] font-medium">
                    {c.category?.name ?? 'Others'}
                  </span>
                  {c.budget ? (
                    <span
                      className={cn(
                        'tnum shrink-0 text-[12px]',
                        c.budget.status === 'over' ? 'text-destructive' : 'text-muted-foreground',
                      )}
                    >
                      {formatMoney(c.total, currency, true)} / {formatMoney(c.budget.limit, currency, true)}
                    </span>
                  ) : (
                    <span className="tnum shrink-0 text-[12px] text-muted-foreground">
                      {formatMoney(c.total, currency, true)} · {Math.round(c.share * 100)}%
                    </span>
                  )}
                </span>
                <span aria-hidden className="mt-2 block h-[3px] overflow-hidden rounded-full bg-muted">
                  {c.budget ? (
                    <span
                      className={cn('block h-full rounded-full', BUDGET_FILL[c.budget.status])}
                      style={{ width: `${Math.min(100, Math.max(2, c.budget.ratio * 100))}%` }}
                    />
                  ) : (
                    <span
                      className={cn(
                        'block h-full rounded-full',
                        i === 0 ? 'bg-primary' : 'bg-muted-foreground/50',
                      )}
                      style={{ width: peak > 0 ? `${Math.max(2, (c.share / peak) * 100)}%` : 0 }}
                    />
                  )}
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </section>
  )
}
