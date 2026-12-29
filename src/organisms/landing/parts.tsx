import type { ReactNode } from 'react'
import { cn } from '@/shared/lib/cn'

/** A full-width band of the page. Its colour goes in `className`; the content keeps one width. */
export function Band({
  as: Tag = 'section',
  className,
  innerClassName,
  children,
  ...props
}: {
  as?: 'header' | 'section' | 'footer'
  id?: string
  className?: string
  innerClassName?: string
  children: ReactNode
}) {
  return (
    <Tag className={cn('px-[max(20px,6vw)] py-[clamp(72px,9vw,128px)]', className)} {...props}>
      <div className={cn('mx-auto max-w-[1200px]', innerClassName)}>{children}</div>
    </Tag>
  )
}

export function Heading({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <h2
      className={cn(
        'text-[clamp(38px,4.6vw,64px)] font-[650] tracking-[-0.035em] text-balance',
        className,
        // Last: a size in className would drop a line height that stands before it.
        'leading-[1.04]',
      )}
    >
      {children}
    </h2>
  )
}

export function Lead({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <p className={cn('max-w-[34em] text-[clamp(17px,1.5vw,20px)] text-pretty', className, 'leading-normal')}>
      {children}
    </p>
  )
}

/** A link to another site: a new tab, and that site learns nothing about the page it came from. */
export function OutLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}>
      {children}
      <span className="sr-only"> (opens in a new tab)</span>
    </a>
  )
}

/** A screenshot in a phone frame that runs off the bottom of its band. */
export function Phone({
  src,
  alt,
  width,
  height,
  lazy = true,
  className,
}: {
  src: string
  alt: string
  width: number
  height: number
  lazy?: boolean
  className?: string
}) {
  return (
    <div className={cn('w-full overflow-hidden border-[#15181b] bg-[#f4f5f6] pt-3.5', className)}>
      <img src={src} alt={alt} width={width} height={height} loading={lazy ? 'lazy' : 'eager'} className="block h-auto w-full" />
    </div>
  )
}
