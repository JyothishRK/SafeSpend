import type { Category } from '@/types'

/** Seeded on first run. Fully editable/deletable by the user afterwards. */
export const DEFAULT_CATEGORIES: Category[] = [
  { id: 'cat-food', name: 'Food', icon: 'utensils', color: 'orange', isDefault: true, sortOrder: 0 },
  { id: 'cat-transport', name: 'Transport', icon: 'car', color: 'blue', isDefault: true, sortOrder: 1 },
  { id: 'cat-shopping', name: 'Shopping', icon: 'shopping-bag', color: 'pink', isDefault: true, sortOrder: 2 },
  { id: 'cat-bills', name: 'Bills', icon: 'receipt', color: 'amber', isDefault: true, sortOrder: 3 },
  { id: 'cat-entertainment', name: 'Entertainment', icon: 'clapperboard', color: 'purple', isDefault: true, sortOrder: 4 },
  { id: 'cat-health', name: 'Health', icon: 'heart-pulse', color: 'red', isDefault: true, sortOrder: 5 },
  { id: 'cat-travel', name: 'Travel', icon: 'plane', color: 'cyan', isDefault: true, sortOrder: 6 },
  { id: 'cat-investment', name: 'Investment', icon: 'trending-up', color: 'teal', isDefault: true, sortOrder: 7 },
  { id: 'cat-groceries', name: 'Groceries', icon: 'shopping-cart', color: 'lime', isDefault: true, sortOrder: 8 },
  { id: 'cat-others', name: 'Others', icon: 'more-horizontal', color: 'slate', isDefault: true, sortOrder: 9 },
]

/** Deleting a category reassigns its expenses here. */
export const FALLBACK_CATEGORY_ID = 'cat-others'
