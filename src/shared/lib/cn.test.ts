import { describe, expect, it } from 'vitest'
import { cn } from '@/shared/lib/cn'

describe('cn', () => {
  it('joins plain string class names', () => {
    expect(cn('a', 'b')).toBe('a b')
  })

  it('drops falsy values (false, null, undefined, empty string)', () => {
    expect(cn('a', false, null, undefined, '', 'b')).toBe('a b')
  })

  it('applies conditional classes from an object', () => {
    expect(cn({ a: true, b: false, c: true })).toBe('a c')
  })

  it('flattens array inputs', () => {
    expect(cn(['a', 'b'], 'c')).toBe('a b c')
  })

  it('resolves conflicting tailwind utility classes, keeping the last one', () => {
    expect(cn('p-2', 'p-4')).toBe('p-4')
  })

  it('keeps non-conflicting classes while merging conflicting ones', () => {
    expect(cn('text-sm font-bold', 'text-lg')).toBe('font-bold text-lg')
  })
})
