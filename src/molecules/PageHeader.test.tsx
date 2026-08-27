import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { PageHeader } from './PageHeader'

describe('PageHeader', () => {
  it('renders the title as a heading', () => {
    render(<PageHeader title="Today" />)
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
  })

  it('renders the subtitle when provided', () => {
    render(<PageHeader title="Today" subtitle="Aug 27" />)
    expect(screen.getByText('Aug 27')).toBeInTheDocument()
  })

  it('omits the subtitle when not provided', () => {
    render(<PageHeader title="Today" />)
    expect(screen.queryByText('Aug 27')).not.toBeInTheDocument()
  })

  it('renders the action node when provided', () => {
    render(<PageHeader title="Today" action={<button>Edit</button>} />)
    expect(screen.getByRole('button', { name: 'Edit' })).toBeInTheDocument()
  })
})
