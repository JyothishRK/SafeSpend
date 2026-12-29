import { cn } from '@/shared/lib/cn'

/** Keyboard focus on the coloured bands, where the app's teal ring would not show. */
export const focusRing = 'focus-visible:outline-3 focus-visible:outline-offset-3 focus-visible:outline-current'

const action =
  'inline-flex min-h-[54px] items-center justify-center rounded-2xl border-[1.5px] px-7 text-[17px] font-semibold transition-transform active:scale-[0.98]'
export const solidAction = cn(action, 'border-transparent bg-white text-[#0b5d53]', focusRing, 'focus-visible:outline-white')
export const outlineAction = cn(action, 'border-[#9fd3ca] text-white', focusRing)
