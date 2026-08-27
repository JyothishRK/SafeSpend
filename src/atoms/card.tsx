import * as React from 'react'
import { cn } from '@/shared/lib/cn'

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('glass-card rounded-3xl', className)}
      {...props}
    />
  )
}
