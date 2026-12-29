import { cn } from '@/shared/lib/cn'
import { SOURCE_CODE } from './facts'
import { StartActions } from './Hero'
import { Band, Heading, OutLink } from './parts'
import { focusRing } from './styles'

const link = cn('inline-flex min-h-11 items-center rounded-lg', focusRing)

export function LandingFooter({ onStart }: { onStart: () => void }) {
  return (
    <Band as="footer" className="bg-[#0b7468] pb-[max(32px,env(safe-area-inset-bottom))] text-white">
      <Heading className="max-w-[11em] text-[clamp(41px,6.6vw,92px)]">Spend without second-guessing</Heading>
      <StartActions onStart={onStart} className="mt-9" />
      <div className="mt-[clamp(64px,8vw,112px)] flex flex-wrap items-center gap-x-7 gap-y-1 border-t border-[#4a9d92] pt-5 text-base">
        <span className="flex-[1_1_min(100%,260px)]">Made by R K Jyothish</span>
        <a href="/privacy.html" className={link}>
          Privacy
        </a>
        <a href="/terms.html" className={link}>
          Terms
        </a>
        <a href="/support.html" className={link}>
          Support
        </a>
        <OutLink href={SOURCE_CODE} className={link}>
          GitHub
        </OutLink>
      </div>
    </Band>
  )
}
