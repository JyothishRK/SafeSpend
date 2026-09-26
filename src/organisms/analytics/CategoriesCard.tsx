import { Link } from 'react-router-dom'
import { CategoryIcon } from '@/molecules/CategoryIcon'
import { Card } from '@/atoms/card'
import { cn } from '@/shared/lib/cn'
import { formatMoney } from '@/shared/lib/money'
import type { Category } from '@/types'

export interface CategorySlice {
  category?: Category
  /** Minor units spent in the reference month. */
  total: number
  /** 0..1 share of the month's spend. */
  share: number
}

interface CategoriesCardProps {
  /** Already sorted, already trimmed to the few worth showing. */
  items: CategorySlice[]
  currency: string
  onSelect: (categoryId?: string) => void
  className?: string
}

/** Where the money actually went — each row drills into a filtered search. */
export function CategoriesCard({ items, currency, onSelect, className }: CategoriesCardProps) {
  return (
    <Card className={cn('flex h-full flex-col p-4', className)}>
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          Categories
        </span>
        <Link to="/categories" className="text-[11px] font-medium text-primary">
          All
        </Link>
      </div>

      {items.length === 0 ? (
        <p className="mt-2 text-[12px] text-muted-foreground">Nothing spent yet.</p>
      ) : (
        <div className="mt-2.5 space-y-2.5">
          {items.map((c) => (
            <button
              type="button"
              key={c.category?.id ?? 'others'}
              onClick={() => onSelect(c.category?.id)}
              disabled={!c.category?.id}
              className="flex w-full items-center gap-2 rounded-lg text-left outline-none disabled:cursor-default focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CategoryIcon category={c.category} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium">
                  {c.category?.name ?? 'Others'}
                </span>
                <span className="tnum block text-[11px] text-muted-foreground">
                  {formatMoney(c.total, currency, true)} · {Math.round(c.share * 100)}%
                </span>
              </span>
            </button>
          ))}
        </div>
      )}
    </Card>
  )
}
