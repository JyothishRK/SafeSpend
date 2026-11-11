import type { CategoryColor } from '@/types'

/**
 * Category accent swatches. Literal class strings so Tailwind's scanner
 * picks them up; each resolves for both themes.
 */
export const CATEGORY_COLORS: Record<CategoryColor, { chip: string; dot: string; hex: string }> = {
  orange: {
    chip: 'bg-orange-100 text-orange-600 dark:bg-white/[0.06] dark:text-orange-400',
    dot: 'bg-orange-500',
    hex: '#f97316',
  },
  blue: {
    chip: 'bg-blue-100 text-blue-600 dark:bg-white/[0.06] dark:text-blue-400',
    dot: 'bg-blue-500',
    hex: '#3b82f6',
  },
  purple: {
    chip: 'bg-purple-100 text-purple-600 dark:bg-white/[0.06] dark:text-purple-400',
    dot: 'bg-purple-500',
    hex: '#a855f7',
  },
  pink: {
    chip: 'bg-pink-100 text-pink-600 dark:bg-white/[0.06] dark:text-pink-400',
    dot: 'bg-pink-500',
    hex: '#ec4899',
  },
  red: {
    chip: 'bg-red-100 text-red-600 dark:bg-white/[0.06] dark:text-red-400',
    dot: 'bg-red-500',
    hex: '#ef4444',
  },
  amber: {
    chip: 'bg-amber-100 text-amber-600 dark:bg-white/[0.06] dark:text-amber-400',
    dot: 'bg-amber-500',
    hex: '#f59e0b',
  },
  teal: {
    chip: 'bg-teal-100 text-teal-600 dark:bg-white/[0.06] dark:text-teal-400',
    dot: 'bg-teal-500',
    hex: '#14b8a6',
  },
  indigo: {
    chip: 'bg-indigo-100 text-indigo-600 dark:bg-white/[0.06] dark:text-indigo-400',
    dot: 'bg-indigo-500',
    hex: '#6366f1',
  },
  lime: {
    chip: 'bg-lime-100 text-lime-600 dark:bg-white/[0.06] dark:text-lime-400',
    dot: 'bg-lime-500',
    hex: '#84cc16',
  },
  cyan: {
    chip: 'bg-cyan-100 text-cyan-600 dark:bg-white/[0.06] dark:text-cyan-400',
    dot: 'bg-cyan-500',
    hex: '#06b6d4',
  },
  rose: {
    chip: 'bg-rose-100 text-rose-600 dark:bg-white/[0.06] dark:text-rose-400',
    dot: 'bg-rose-500',
    hex: '#f43f5e',
  },
  slate: {
    chip: 'bg-slate-200 text-slate-600 dark:bg-white/[0.06] dark:text-slate-400',
    dot: 'bg-slate-500',
    hex: '#64748b',
  },
}

export const COLOR_KEYS = Object.keys(CATEGORY_COLORS) as CategoryColor[]
