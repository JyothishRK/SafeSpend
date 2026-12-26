import type { ComponentPropsWithoutRef } from 'react'
import { Input } from '@/atoms/input'
import { Label } from '@/atoms/label'

interface PasswordFieldProps extends Omit<ComponentPropsWithoutRef<typeof Input>, 'onChange' | 'value'> {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
}

export function PasswordField({ id, label, value, onChange, ...rest }: PasswordFieldProps) {
  return (
    <div>
      <Label htmlFor={id} className="text-[11px] tracking-[0.08em] uppercase">
        {label}
      </Label>
      <Input
        id={id}
        type="password"
        required
        maxLength={200}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-2 h-12"
        {...rest}
      />
    </div>
  )
}
