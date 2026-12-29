import { cn } from '@/shared/lib/cn'
import { PRODUCT_HUNT } from './facts'
import { Band, Heading, Lead, OutLink } from './parts'
import { focusRing } from './styles'

/**
 * A plain link, not Product Hunt's badge: their image would tell them about every visit, and the page's
 * security policy blocks it.
 */
export function LaunchBand({ launched }: { launched: boolean }) {
  return (
    <Band
      className="bg-[#b34d15] py-[clamp(48px,5vw,72px)] text-white"
      innerClassName="flex flex-wrap items-center gap-x-16 gap-y-6"
    >
      {launched ? (
        <>
          <div className="flex-[1.4_1_min(100%,460px)]">
            <Heading className="text-[clamp(34px,3.8vw,52px)]">We’re on Product Hunt</Heading>
            <Lead className="mt-3.5">Tried SafeSpend? Tell us what works and what’s missing.</Lead>
          </div>
          <OutLink
            href={PRODUCT_HUNT}
            className={cn(
              'inline-flex min-h-[54px] items-center gap-3 rounded-2xl bg-white pr-6 pl-3 text-[17px] font-semibold text-[#111417]',
              focusRing,
              'focus-visible:outline-white',
            )}
          >
            <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-[#b34d15] text-lg font-bold text-white">
              P
            </span>
            See SafeSpend on Product Hunt
          </OutLink>
        </>
      ) : (
        <>
          <Heading className="flex-[1.4_1_min(100%,460px)] text-[clamp(34px,3.8vw,52px)]">
            Launching on Product Hunt on 7&nbsp;January
          </Heading>
          <Lead className="flex-[1_1_min(100%,320px)]">
            SafeSpend is open now, so you can try it before launch day. Then come and say what you think.
          </Lead>
        </>
      )}
    </Band>
  )
}
