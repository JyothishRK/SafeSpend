import { useRef, useState } from 'react'
import { cn } from '@/shared/lib/cn'
import { CLAUDE_DIRECTORY, CONNECTOR } from './facts'
import { Band, Heading, Lead, OutLink } from './parts'
import { focusRing, solidAction } from './styles'

const STEPS = [
  'Open SafeSpend in Claude’s directory',
  'Press Connect, then sign in or create an account',
  'Tell Claude what you spent',
]

const TALKS = [
  {
    label: 'Log',
    ask: 'Add 12 for lunch and 4 for the bus',
    answer: 'Logged both, $16 in total. You can still spend $69 today.',
  },
  {
    label: 'Look back',
    ask: 'Where did my money go this month?',
    answer: 'Mostly food, then groceries. You’ve spent $1,056 so far.',
    totals: [
      { name: 'Food', amount: 348 },
      { name: 'Groceries', amount: 276 },
      { name: 'Shopping', amount: 130 },
    ],
  },
  {
    label: 'Bills',
    ask: 'Rent of 900 goes out on the 1st of each month',
    answer: 'Done. $900 for rent will be added on the 1st of every month.',
  },
  {
    label: 'Fix',
    ask: 'That lunch was 14, not 12',
    answer: 'Changed lunch to $14. That leaves $67 for today.',
  },
]

function ConnectorAddress() {
  const [copied, setCopied] = useState(false)
  const address = useRef<HTMLElement>(null)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(CONNECTOR)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      // No permission to copy: select the address, so that one more tap or key press copies it.
      if (address.current) window.getSelection()?.selectAllChildren(address.current)
    }
  }
  return (
    <div className="flex max-w-full min-w-0 flex-wrap items-center gap-x-3 gap-y-2 rounded-2xl bg-[#0a2f2a] py-2 pr-2 pl-5">
      <code ref={address} className="text-[15px] [overflow-wrap:anywhere]">
        {CONNECTOR}
      </code>
      <button
        type="button"
        aria-label={copied ? 'Copied the connector address' : 'Copy the connector address'}
        onClick={() => void copy()}
        className={cn(
          'min-h-11 rounded-[11px] bg-[#cfe9e4] px-[18px] text-base font-semibold text-[#063f38]',
          focusRing,
          'focus-visible:outline-white',
        )}
      >
        {copied ? 'Copied' : 'Copy'}
      </button>
      <span role="status" className="sr-only">
        {copied && 'Address copied'}
      </span>
    </div>
  )
}

export function ClaudeSection() {
  const [picked, setPicked] = useState(1)
  const talk = TALKS[picked]
  return (
    <Band id="claude" className="bg-[#063f38] text-white" innerClassName="flex flex-wrap gap-x-20 gap-y-14">
      <div className="flex min-w-0 flex-[1_1_min(100%,440px)] flex-col items-start gap-6">
        <Heading className="text-[clamp(46px,5.3vw,74px)]">Just tell Claude</Heading>
        <Lead className="text-[#cfe9e4]">
          SafeSpend is in Claude’s directory. Add it once, then log expenses, set budgets and ask questions in a
          normal chat. The app shows the same data.
        </Lead>
        <ol className="my-2 flex flex-col gap-3.5">
          {STEPS.map((step, i) => (
            <li key={step} className="flex items-baseline gap-3.5 text-lg leading-snug">
              <span aria-hidden="true" className="min-w-[22px] text-[28px] font-[650] tracking-[-0.03em] text-[#7fd6c4]">
                {i + 1}
              </span>
              {step}
            </li>
          ))}
        </ol>
        <OutLink href={CLAUDE_DIRECTORY} className={solidAction}>
          Add to Claude
        </OutLink>
      </div>

      <div className="flex min-w-0 flex-[1_1_min(100%,440px)] flex-col gap-6">
        <div role="group" aria-label="Example conversations with Claude" className="flex flex-wrap gap-2.5">
          {TALKS.map((t, i) => (
            <button
              key={t.label}
              type="button"
              aria-pressed={i === picked}
              onClick={() => setPicked(i)}
              className={cn(
                'min-h-[46px] rounded-full border-[1.5px] border-[#5f9a90] px-[18px] text-base font-medium',
                focusRing,
                i === picked && 'bg-white text-[#063f38] focus-visible:outline-white',
              )}
            >
              {t.label}
            </button>
          ))}
        </div>
        <div
          aria-live="polite"
          className="flex min-h-[430px] flex-col gap-3.5 text-[clamp(20px,1.9vw,25px)] leading-[1.38] tracking-[-0.01em]"
        >
          <p className="max-w-[88%] self-end rounded-[28px] rounded-br-lg bg-[#0b7468] px-[26px] py-5">
            <span className="sr-only">You: </span>
            {talk.ask}
          </p>
          <div className="max-w-[94%] self-start rounded-[28px] rounded-bl-lg bg-white px-[26px] py-5 text-[#111417]">
            <p className="mb-1 text-[15px] text-[#5c636b]">Claude</p>
            <p>{talk.answer}</p>
            {talk.totals && (
              <ul className="mt-4 flex flex-col gap-3 text-base tracking-normal">
                {talk.totals.map((c) => (
                  <li key={c.name}>
                    <span className="mb-1.5 flex justify-between">
                      <span>{c.name}</span>
                      <span className="font-semibold">${c.amount}</span>
                    </span>
                    <span className="block h-2.5 rounded-full bg-[#e9ebee]">
                      <span
                        className="block h-full rounded-full bg-[#0b7468]"
                        style={{ width: `${(c.amount / talk.totals[0].amount) * 100}%` }}
                      />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      <div className="flex flex-[1_1_100%] flex-wrap items-center justify-between gap-x-10 gap-y-4 border-t border-[#2f6a61] pt-7">
        <p className="flex-[1_1_min(100%,360px)] text-[17px] leading-normal text-[#cfe9e4]">
          <b className="font-semibold text-white">A full MCP server with 13 tools.</b> To connect it by hand, add this
          address as a custom connector.
        </p>
        <ConnectorAddress />
      </div>
    </Band>
  )
}
