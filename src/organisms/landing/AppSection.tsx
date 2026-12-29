import { CURRENCY_COUNT } from '@/constants/currencies'
import { Band, Heading, Lead, Phone } from './parts'

const FEATURES = [
  { title: 'Works offline', text: 'Log without a connection. With an account, it syncs later.' },
  { title: 'Handles the bills', text: 'Rent and subscriptions add themselves on their date.' },
  {
    title: 'Speaks your currency',
    text: `Starts in the one used where you are, with ${CURRENCY_COUNT} to choose from.`,
  },
  { title: 'Warns you in time', text: 'With an account, get reminders and budget alerts, if you turn them on.' },
]

const frame = 'rounded-t-[clamp(28px,3.4vw,44px)] border-[7px] border-b-0'

export function AppSection() {
  return (
    <Band className="overflow-hidden bg-card pb-0" innerClassName="flex flex-wrap gap-x-[72px] gap-y-14">
      <div className="min-w-0 flex-[1_1_min(100%,380px)] pb-[clamp(8px,7vw,100px)]">
        <Heading>Every day, week and category</Heading>
        <Lead className="mt-5 text-muted-foreground">
          Open it in the browser, and add it to your home screen if you like.
        </Lead>
        <ul className="mt-10 grid grid-cols-[repeat(auto-fit,minmax(min(100%,220px),1fr))] gap-x-8 gap-y-7">
          {FEATURES.map((f) => (
            <li key={f.title}>
              <h3 className="mb-1 text-xl font-semibold tracking-[-0.015em]">{f.title}</h3>
              <p className="text-[17px] leading-normal text-muted-foreground">{f.text}</p>
            </li>
          ))}
        </ul>
      </div>
      <div className="flex min-w-0 flex-[1.15_1_min(100%,460px)] items-end justify-center gap-[clamp(12px,2vw,28px)] *:max-w-[290px] *:min-w-0 *:flex-1">
        <Phone
          src="/landing/calendar.webp"
          alt="The calendar, with a mark on each day that has spending"
          width={840}
          height={1818}
          className={`h-[clamp(330px,42vw,560px)] ${frame}`}
        />
        <Phone
          src="/landing/analytics.webp"
          alt="Analytics: this week against last week, then spending by category"
          width={840}
          height={1980}
          className={`h-[clamp(390px,48vw,640px)] ${frame}`}
        />
      </div>
    </Band>
  )
}
