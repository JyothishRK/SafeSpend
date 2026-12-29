import { Link } from 'react-router-dom'
import { cn } from '@/shared/lib/cn'
import { CLAUDE_DIRECTORY, PRODUCT_HUNT } from './facts'
import { Band, Lead, OutLink, Phone } from './parts'
import { focusRing, outlineAction, solidAction } from './styles'

export function StartActions({ onStart, className }: { onStart: () => void; className?: string }) {
  return (
    <div className={cn('flex flex-wrap gap-3', className)}>
      <button type="button" onClick={onStart} className={solidAction}>
        Start free
      </button>
      <OutLink href={CLAUDE_DIRECTORY} className={outlineAction}>
        Add to Claude
      </OutLink>
    </div>
  )
}

export function Hero({ onStart, launched }: { onStart: () => void; launched: boolean }) {
  const navLink = cn('inline-flex min-h-11 items-center rounded-lg text-base font-medium', focusRing)
  const textLink = cn('rounded font-semibold text-white underline underline-offset-4', focusRing)
  return (
    <Band as="header" className="overflow-hidden bg-[#0b7468] pt-[env(safe-area-inset-top)] pb-0 text-white">
      <nav aria-label="Main" className="flex items-center gap-[clamp(16px,2vw,28px)] py-5 whitespace-nowrap">
        <span className="mr-auto flex items-center gap-3 text-[21px] font-[650] tracking-[-0.02em]">
          <img src="/favicon.svg" alt="" width={38} height={38} className="rounded-[10px] ring-[1.5px] ring-white" />
          SafeSpend
        </span>
        <a href="#claude" className={cn(navLink, 'max-[420px]:hidden')}>
          With Claude
        </a>
        <Link to="/login" className={navLink}>
          Log in
        </Link>
      </nav>
      <div className="flex flex-wrap items-center gap-x-14">
        <div className="min-w-0 flex-[1.35_1_min(100%,480px)] pt-[clamp(28px,4vw,56px)] pb-[clamp(40px,5vw,72px)]">
          <h1 className="text-[clamp(50px,7vw,100px)] leading-[0.99] font-[650] tracking-[-0.045em] text-balance">
            Know what’s safe to spend today
          </h1>
          <Lead className="mt-6 text-[clamp(18px,1.7vw,22px)] text-[#e3f3f0]">
            Your monthly budget becomes one number, worked out fresh every day. Log what you spend in the app, or
            just tell Claude.
          </Lead>
          <StartActions onStart={onStart} className="mt-8" />
          <p className="mt-5 max-w-[34em] text-base leading-normal text-[#e3f3f0]">
            No account needed: your entries stay on this device, without a backup, until you{' '}
            <Link to="/register" className={textLink}>
              create one
            </Link>
            .{' '}
            {launched ? (
              <OutLink href={PRODUCT_HUNT} className={textLink}>
                See SafeSpend on Product Hunt
              </OutLink>
            ) : (
              'Launching on Product Hunt on 7\u00a0January.'
            )}
          </p>
        </div>
        <div className="flex min-w-0 flex-[1_1_min(100%,380px)] justify-center">
          <div className="relative w-[min(320px,80vw)]">
            <Phone
              src="/landing/today.webp"
              alt="SafeSpend on a phone. Lunch and the bus were added, and $69 is still safe to spend today."
              width={840}
              height={1818}
              lazy={false}
              className="h-[716px] rounded-t-[52px] border-[9px] border-b-0"
            />
            <div className="absolute inset-x-[-22px] bottom-5 flex flex-col gap-2.5 text-[17px] leading-[1.35] *:px-[18px] *:py-3.5 *:shadow-[0_10px_28px_#0a201c40]">
              <p className="self-end rounded-[22px] rounded-br-md bg-[#111417]">
                <span className="sr-only">You: </span>Add 12 for lunch and 4 for the bus
              </p>
              <p className="self-start rounded-[22px] rounded-bl-md bg-white text-[#111417]">
                <span className="block text-sm text-[#5c636b]">Claude</span>
                Logged both. <b className="font-[650]">$69</b> is still safe today.
              </p>
            </div>
          </div>
        </div>
      </div>
    </Band>
  )
}
