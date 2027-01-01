import { zodResolver } from '@hookform/resolvers/zod'
import { Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { z } from '@/shared/lib/zod'
import { ConfirmDialog } from '@/molecules/ConfirmDialog'
import { Button } from '@/atoms/button'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'
import { Sheet, SheetContent } from '@/atoms/sheet'
import { CATEGORY_COLORS, COLOR_KEYS } from '@/constants/colors'
import { getIcon, ICON_KEYS } from '@/constants/icons'
import { cn } from '@/shared/lib/cn'
import { currencySymbol, hasThreeDecimals, toMajorString, toMinor } from '@/shared/lib/money'
import { useDataStore } from '@/shared/stores/useDataStore'
import { useSettingsStore } from '@/shared/stores/useSettingsStore'
import { toast } from '@/shared/stores/useToastStore'
import type { Category, CategoryColor } from '@/types'

const schema = z.object({
  name: z.string().trim().min(1, 'Name your category').max(24, 'Keep it under 24 characters'),
  icon: z.string().min(1),
  color: z.string().min(1),
  // Major units as typed; empty (or 0) means no limit.
  limit: z
    .string()
    .trim()
    .refine((v) => v === '' || Number.isFinite(Number(v)), 'Enter a valid amount')
    .refine((v) => !(Number(v) < 0), "Limit can't be negative"),
})

type FormValues = z.infer<typeof schema>

interface CategoryFormSheetProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  category?: Category
  canDelete?: boolean
}

export function CategoryFormSheet({ open, onOpenChange, category, canDelete }: CategoryFormSheetProps) {
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [iconQuery, setIconQuery] = useState('')
  const editing = Boolean(category)
  const currency = useSettingsStore((s) => s.currency)
  const filteredIconKeys = ICON_KEYS.filter((key) =>
    key.toLowerCase().includes(iconQuery.trim().toLowerCase()),
  )

  const form = useForm<FormValues>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', icon: 'sparkles', color: 'teal', limit: '' },
  })

  useEffect(() => {
    if (!open) return
    setIconQuery('')
    const limit = category && useSettingsStore.getState().categoryBudgets?.[category.id]
    form.reset(
      category
        ? {
            name: category.name,
            icon: category.icon,
            color: category.color,
            limit: limit ? toMajorString(limit, currency) : '',
          }
        : { name: '', icon: 'sparkles', color: 'teal', limit: '' },
    )
  }, [open, category, form, currency])

  const onSubmit = (v: FormValues) => {
    const store = useDataStore.getState()
    const exists = store.categories.some(
      (c) => c.id !== category?.id && c.name.toLowerCase() === v.name.trim().toLowerCase(),
    )
    if (exists) {
      form.setError('name', { message: 'A category with this name already exists' })
      return
    }
    const input = { name: v.name.trim(), icon: v.icon, color: v.color as CategoryColor }
    const id = category ? category.id : store.addCategory(input).id
    if (category) store.updateCategory(category.id, input)
    useSettingsStore.getState().setCategoryBudget(id, v.limit === '' ? null : toMinor(v.limit, currency))
    toast(category ? 'Category updated' : 'Category created', 'success')
    onOpenChange(false)
  }

  const err = form.formState.errors
  const values = form.watch()
  const PreviewIcon = getIcon(values.icon)

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent title={editing ? 'Edit category' : 'New category'}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 pt-2">
            <div className="flex items-center gap-3">
              <span
                className={cn(
                  'flex size-14 items-center justify-center rounded-2xl',
                  CATEGORY_COLORS[(values.color as CategoryColor) ?? 'teal'].chip,
                )}
              >
                <PreviewIcon className="size-7" />
              </span>
              <div className="flex-1">
                <Label htmlFor="cat-name">Name *</Label>
                <Input
                  id="cat-name"
                  placeholder="e.g. Coffee"
                  className="mt-1.5"
                  {...form.register('name')}
                />
              </div>
            </div>
            {err.name && <p className="text-[12px] text-destructive">{err.name.message}</p>}

            <div>
              <Label htmlFor="cat-limit">Monthly limit</Label>
              <div className="relative mt-1.5">
                <span className="tnum pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-[15px] text-muted-foreground">
                  {currencySymbol(currency)}
                </span>
                <Input
                  id="cat-limit"
                  type="number"
                  inputMode="decimal"
                  step={hasThreeDecimals(currency) ? '0.001' : '0.01'}
                  placeholder="No limit"
                  className="tnum"
                  style={{ paddingLeft: 25 + currencySymbol(currency).length * 11 }}
                  aria-invalid={Boolean(err.limit)}
                  aria-describedby="cat-limit-hint"
                  {...form.register('limit')}
                />
              </div>
              <p
                id="cat-limit-hint"
                className={cn('mt-1.5 text-[12px]', err.limit ? 'text-destructive' : 'text-muted-foreground')}
              >
                {err.limit?.message ?? 'Optional. Saved on this device.'}
              </p>
            </div>

            <div>
              <Label>Color *</Label>
              <Controller
                control={form.control}
                name="color"
                render={({ field }) => (
                  <div className="mt-2 grid grid-cols-6 justify-items-center gap-y-1">
                    {COLOR_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        aria-label={key}
                        aria-pressed={field.value === key}
                        onClick={() => field.onChange(key)}
                        className="flex size-11 items-center justify-center rounded-full"
                      >
                        <span
                          className={cn(
                            'size-8 rounded-full transition-shadow',
                            CATEGORY_COLORS[key].dot,
                            field.value === key &&
                              'ring-2 ring-foreground ring-offset-2 ring-offset-background',
                          )}
                        />
                      </button>
                    ))}
                  </div>
                )}
              />
            </div>

            <div>
              <Label>Icon *</Label>
              <Input
                placeholder="Search icons…"
                className="mt-1.5 mb-2"
                value={iconQuery}
                onChange={(e) => setIconQuery(e.target.value)}
              />
              <Controller
                control={form.control}
                name="icon"
                render={({ field }) =>
                  filteredIconKeys.length === 0 ? (
                    <p className="mt-2 py-3 text-center text-[13px] text-muted-foreground">
                      No icons match "{iconQuery}"
                    </p>
                  ) : (
                    <div className="mt-2 grid max-h-52 grid-cols-6 gap-2 overflow-y-auto">
                      {filteredIconKeys.map((key) => {
                        const Icon = getIcon(key)
                        return (
                          <button
                            key={key}
                            type="button"
                            aria-label={key}
                            aria-pressed={field.value === key}
                            onClick={() => field.onChange(key)}
                            className={cn(
                              'flex aspect-square min-h-11 items-center justify-center rounded-xl transition-colors',
                              field.value === key
                                ? 'bg-muted text-foreground ring-2 ring-foreground ring-inset'
                                : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                            )}
                          >
                            <Icon className="size-5" />
                          </button>
                        )
                      })}
                    </div>
                  )
                }
              />
            </div>

            <div className="flex gap-2.5">
              {editing && canDelete && (
                <Button
                  type="button"
                  variant="outline"
                  className="text-destructive"
                  aria-label="Delete category"
                  onClick={() => setConfirmOpen(true)}
                >
                  <Trash2 aria-hidden="true" />
                </Button>
              )}
              <Button type="submit" size="lg" className="flex-1" disabled={form.formState.isSubmitting}>
                {editing ? 'Save changes' : 'Create category'}
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>

      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete "${category?.name}"?`}
        description='Expenses in this category will be moved to "Others". This can&apos;t be undone.'
        onConfirm={() => {
          if (category) {
            useDataStore.getState().deleteCategory(category.id)
            useSettingsStore.getState().setCategoryBudget(category.id, null)
            toast('Category deleted — expenses moved to Others', 'success')
          }
          onOpenChange(false)
        }}
      />
    </>
  )
}
