import { CATEGORY_COLORS } from '@/constants/colors'
import { getIcon } from '@/constants/icons'
import { cn } from '@/shared/lib/cn'
import type { Category } from '@/types'

interface CategoryIconProps {
  category?: Pick<Category, 'icon' | 'color'>
  size?: 'sm' | 'md' | 'lg'
  className?: string
}

const sizes = {
  sm: { chip: 'size-8 rounded-lg', icon: 'size-4' },
  md: { chip: 'size-11 rounded-xl', icon: 'size-5' },
  lg: { chip: 'size-14 rounded-2xl', icon: 'size-7' },
}

export function CategoryIcon({ category, size = 'md', className }: CategoryIconProps) {
  const Icon = getIcon(category?.icon ?? 'more-horizontal')
  const colors = CATEGORY_COLORS[category?.color ?? 'slate']
  const s = sizes[size]
  return (
    <span
      aria-hidden
      className={cn('inline-flex shrink-0 items-center justify-center', s.chip, colors.chip, className)}
    >
      <Icon className={s.icon} />
    </span>
  )
}
