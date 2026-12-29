import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_CATEGORIES } from '@/constants/categories'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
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
    useSettingsStore.setState({ categoryBudgets: {} })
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

  it('names the icon-only delete button for screen readers', () => {
    useDataStore.setState({ categories: [existing] })
    render(<CategoryFormSheet open onOpenChange={vi.fn()} category={existing} canDelete />)
    expect(screen.getByRole('button', { name: 'Delete category' })).toBeInTheDocument()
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

  describe('monthly limit', () => {
    const budgets = () => useSettingsStore.getState().categoryBudgets

    it('saves a limit for a new category under its new id, in minor units', async () => {
      const user = userEvent.setup()
      useDataStore.setState({ categories: [existing] })
      render(<CategoryFormSheet open onOpenChange={vi.fn()} />)
      expect(screen.getByText('Optional. Saved on this device.')).toBeInTheDocument()

      await user.type(screen.getByLabelText('Name *'), 'Pets')
      await user.type(screen.getByLabelText('Monthly limit'), '1250.5')
      await user.click(screen.getByRole('button', { name: 'Create category' }))

      const pets = useDataStore.getState().categories.find((c) => c.name === 'Pets')!
      expect(budgets()).toEqual({ [pets.id]: 125050 })
    })

    it('prefills the existing limit when editing and saves a change', async () => {
      const user = userEvent.setup()
      useDataStore.setState({ categories: [existing] })
      useSettingsStore.setState({ categoryBudgets: { 'cat-food': 500000 } })
      render(<CategoryFormSheet open onOpenChange={vi.fn()} category={existing} />)

      const field = screen.getByLabelText('Monthly limit')
      expect(field).toHaveValue(5000)
      await user.clear(field)
      await user.type(field, '6000')
      await user.click(screen.getByRole('button', { name: 'Save changes' }))
      expect(budgets()).toEqual({ 'cat-food': 600000 })
    })

    it('clears the limit when the field is emptied', async () => {
      const user = userEvent.setup()
      useDataStore.setState({ categories: [existing] })
      useSettingsStore.setState({ categoryBudgets: { 'cat-food': 500000 } })
      render(<CategoryFormSheet open onOpenChange={vi.fn()} category={existing} />)

      await user.clear(screen.getByLabelText('Monthly limit'))
      await user.click(screen.getByRole('button', { name: 'Save changes' }))
      expect(budgets()).toEqual({})
    })

    it('rejects a negative limit inline and saves nothing', async () => {
      const user = userEvent.setup()
      useDataStore.setState({ categories: [existing] })
      const onOpenChange = vi.fn()
      render(<CategoryFormSheet open onOpenChange={onOpenChange} />)

      await user.type(screen.getByLabelText('Name *'), 'Pets')
      await user.type(screen.getByLabelText('Monthly limit'), '-50')
      await user.click(screen.getByRole('button', { name: 'Create category' }))

      expect(await screen.findByText("Limit can't be negative")).toBeInTheDocument()
      expect(onOpenChange).not.toHaveBeenCalled()
      expect(useDataStore.getState().categories).toHaveLength(1)
      expect(budgets()).toEqual({})
    })

    it('deleting the category clears its limit', async () => {
      const user = userEvent.setup()
      useDataStore.setState({ categories: [existing] })
      useSettingsStore.setState({ categoryBudgets: { 'cat-food': 500000 } })
      render(<CategoryFormSheet open onOpenChange={vi.fn()} category={existing} canDelete />)

      await user.click(screen.getAllByRole('button').find((b) => b.className.includes('text-destructive'))!)
      await user.click(await screen.findByRole('button', { name: /^(Delete|Confirm)/ }))
      expect(budgets()).toEqual({})
    })
  })
})
