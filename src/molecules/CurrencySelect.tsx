import { useMemo } from 'react'
import { Select } from '@/atoms/select'
import { currencyGroups } from '@/constants/currencies'
import { currencySymbol } from '@/shared/lib/money'

interface CurrencySelectProps {
  value: string
  onChange: (currency: string) => void
  className?: string
}

export function CurrencySelect({ value, onChange, className }: CurrencySelectProps) {
  const { common, others } = useMemo(currencyGroups, [])
  // The name comes first, so that typing it finds it.
  const options = (list: typeof common) =>
    list.map(({ code, name }) => {
      const symbol = currencySymbol(code)
      return (
        <option key={code} value={code}>
          {name} ({symbol === code ? code : `${code} ${symbol}`})
        </option>
      )
    })
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} aria-label="Currency" className={className}>
      <optgroup label="Common">{options(common)}</optgroup>
      <optgroup label="All others">{options(others)}</optgroup>
    </Select>
  )
}
