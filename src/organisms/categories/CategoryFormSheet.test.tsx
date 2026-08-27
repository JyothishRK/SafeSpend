import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/constants/categories'
import { useDataStore } from '@/shared/stores/useDataStore'
import type { Category } from '@/types'
import { CategoryFormSheet } from './CategoryFormSheet'

const existing: Category = {
  id: 'cat-food',
  name: 'Food',
  icon: 'utensils',
  color: 'orange',
  isDefault: true,
  sortOrder: 0,
}

describe('CategoryFormSheet', () => {
  afterEach(() => {
    useDataStore.setState({ categories: DEFAULT_CATEGORIES })
  })

  it('icon search filters the visible icon grid', async () => {
    const user = userEvent.setup()
    render(<CategoryFormSheet open onOpenChange={vi.fn()} />)
    await user.type(screen.getByPlaceholderText('Search icons…'), 'dumbbell')
    expect(screen.getByRole('button', { name: 'dumbbell' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'utensils' })).not.toBeInTheDocument()
  })

  it('shows an empty state when the icon search matches nothing', async () => {
    const user = userEvent.setup()
    render(<CategoryFormSheet open onOpenChange={vi.fn()} />)
    await user.type(screen.getByPlaceholderText('Search icons…'), 'zzznomatch')
    expect(screen.getByText('No icons match "zzznomatch"')).toBeInTheDocument()
  })

  it('blocks submit with an inline error on a duplicate name (case-insensitive)', async () => {
    const user = userEvent.setup()
    useDataStore.setState({ categories: [existing] })
    const onOpenChange = vi.fn()
    render(<CategoryFormSheet open onOpenChange={onOpenChange} />)

    await user.type(screen.getByLabelText('Name *'), 'FOOD')
    await user.click(screen.getByRole('button', { name: 'Create category' }))

    expect(await screen.findByText('A category with this name already exists')).toBeInTheDocument()
    expect(onOpenChange).not.toHaveBeenCalled()
    expect(useDataStore.getState().categories).toHaveLength(1)
  })

  it('creates a new category on valid submit', async () => {
    const user = userEvent.setup()
    useDataStore.setState({ categories: [existing] })
    const onOpenChange = vi.fn()
    render(<CategoryFormSheet open onOpenChange={onOpenChange} />)

    await user.type(screen.getByLabelText('Name *'), 'Pets')
    await user.click(screen.getByRole('button', { name: 'Create category' }))

    expect(useDataStore.getState().categories.map((c) => c.name)).toContain('Pets')
    expect(onOpenChange).toHaveBeenCalledWith(false)
  })

  it('does not offer delete when canDelete is false', () => {
    render(<CategoryFormSheet open onOpenChange={vi.fn()} category={existing} canDelete={false} />)
    expect(screen.queryByRole('button', { name: '' })).not.toBeInTheDocument()
  })

  it('offers delete when editing with canDelete true, and confirms before deleting', async () => {
    const user = userEvent.setup()
    useDataStore.setState({ categories: [existing] })
    const onOpenChange = vi.fn()
    render(<CategoryFormSheet open onOpenChange={onOpenChange} category={existing} canDelete />)

    const buttons = screen.getAllByRole('button')
    const deleteButton = buttons.find((b) => b.className.includes('text-destructive'))
    expect(deleteButton).toBeTruthy()
    await user.click(deleteButton!)

    expect(await screen.findByText('Delete "Food"?')).toBeInTheDocument()
    expect(useDataStore.getState().categories).toHaveLength(1)
  })
})
