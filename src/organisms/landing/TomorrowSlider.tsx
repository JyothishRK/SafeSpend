import { useState } from 'react'
import { cn } from '@/shared/lib/cn'
import { EXAMPLE, tomorrowAfter } from './facts'
import { Band, Heading, Lead } from './parts'

const bar =
  'rounded-t-[22px] px-2 pt-[18px] text-center text-[clamp(48px,5.4vw,76px)] leading-none font-bold tracking-[-0.045em] text-white transition-[height,background-color] duration-200'
const height = (amount: number) => amount * 3.6

export function TomorrowSlider() {
  const [spend, setSpend] = useState(10)
  const tomorrow = tomorrowAfter(spend)
  return (
    <Band innerClassName="flex flex-wrap items-end gap-x-20 gap-y-14">
      <div className="min-w-0 flex-[1_1_min(100%,440px)]">
        <Heading>Save today, spend more tomorrow</Heading>
        <Lead className="mt-5 text-muted-foreground">
          Say you have ${EXAMPLE.left} left and {EXAMPLE.days} days to go. Today’s number is ${EXAMPLE.today}. Spend
          less and tomorrow’s goes up. Spend more and it comes down.
        </Lead>
        <label htmlFor="example-spend" className="mt-9 block text-xl font-semibold tracking-[-0.015em]">
          If you spend ${spend} today
        </label>
        <input
          id="example-spend"
          type="range"
          min={0}
          max={200}
          step={5}
          value={spend}
          onChange={(e) => setSpend(Number(e.target.value))}
          aria-valuetext={`$${spend} today, $${tomorrow} safe to spend tomorrow`}
          className="mt-3 h-11 w-full cursor-pointer rounded-lg accent-primary outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
        <div aria-hidden="true" className="mt-2 flex justify-between text-[15px] text-muted-foreground">
          <span>$0</span>
          <span>$200</span>
        </div>
      </div>
      <div className="min-w-0 flex-[1_1_min(100%,440px)]">
        <div className="grid h-[380px] grid-cols-2 items-end gap-x-5 border-b-2 border-input">
          <div className={cn(bar, 'bg-[#69727a]')} style={{ height: height(EXAMPLE.today) }}>
            ${EXAMPLE.today}
          </div>
          <div
            className={cn(bar, tomorrow >= EXAMPLE.today ? 'bg-[#0b7468]' : 'bg-[#b34d15]')}
            style={{ height: height(tomorrow) }}
          >
            ${tomorrow}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-x-5 pt-3.5 text-center text-lg font-semibold">
          <span>Today</span>
          <span>Tomorrow</span>
        </div>
      </div>
    </Band>
  )
}
