/**
 * Seeded for every new account. Ids intentionally match the frontend's
 * guest-mode defaults (src/constants/categories.ts) so a guest upgrade
 * needs no id remapping.
 */
export const DEFAULT_CATEGORIES = [
  { id: 'cat-food', name: 'Food', icon: 'utensils', color: 'orange' },
  { id: 'cat-transport', name: 'Transport', icon: 'car', color: 'blue' },
  { id: 'cat-shopping', name: 'Shopping', icon: 'shopping-bag', color: 'pink' },
  { id: 'cat-bills', name: 'Bills', icon: 'receipt', color: 'amber' },
  { id: 'cat-entertainment', name: 'Entertainment', icon: 'clapperboard', color: 'purple' },
  { id: 'cat-health', name: 'Health', icon: 'heart-pulse', color: 'red' },
  { id: 'cat-travel', name: 'Travel', icon: 'plane', color: 'cyan' },
  { id: 'cat-investment', name: 'Investment', icon: 'trending-up', color: 'teal' },
  { id: 'cat-groceries', name: 'Groceries', icon: 'shopping-cart', color: 'lime' },
  { id: 'cat-others', name: 'Others', icon: 'more-horizontal', color: 'slate' },
].map((c, i) => ({ ...c, isDefault: true, sortOrder: i }))

export const FALLBACK_CATEGORY_ID = 'cat-others'
