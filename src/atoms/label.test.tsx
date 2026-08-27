import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Input } from './input'
import { Label } from './label'

describe('Label', () => {
  it('renders its text', () => {
    render(<Label htmlFor="email">Email</Label>)
    expect(screen.getByText('Email')).toBeInTheDocument()
  })

  it('associates with a form control via htmlFor', () => {
    render(
      <>
        <Label htmlFor="email">Email</Label>
        <Input id="email" />
      </>,
    )
    expect(screen.getByLabelText('Email')).toBeInTheDocument()
  })

  it('applies base classes', () => {
    render(<Label htmlFor="email">Email</Label>)
    expect(screen.getByText('Email').className).toContain('text-muted-foreground')
  })

  it('merges a custom className', () => {
    render(
      <Label htmlFor="email" className="custom-label">
        Email
      </Label>,
    )
    expect(screen.getByText('Email').className).toContain('custom-label')
  })
})
