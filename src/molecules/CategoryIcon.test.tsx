import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CategoryIcon } from './CategoryIcon'

describe('CategoryIcon', () => {
  it('renders the fallback icon and slate color when no category is given', () => {
    const { container } = render(<CategoryIcon />)
    expect(container.querySelector('svg')).toBeInTheDocument()
    expect(container.querySelector('span')).toHaveClass('size-11') // md default
  })

  it('renders an icon for a known category icon/color', () => {
    const { container } = render(<CategoryIcon category={{ icon: 'coffee', color: 'orange' }} />)
    expect(container.querySelector('svg')).toBeInTheDocument()
  })

  it('applies the requested size variant', () => {
    const { container } = render(<CategoryIcon size="lg" />)
    expect(container.querySelector('span')).toHaveClass('size-14')
  })

  it('merges a custom className', () => {
    const { container } = render(<CategoryIcon className="custom-class" />)
    expect(container.querySelector('span')).toHaveClass('custom-class')
  })
})
