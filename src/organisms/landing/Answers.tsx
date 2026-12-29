import { Band, Heading } from './parts'

const ANSWERS = [
  { q: 'Is it free?', a: 'Yes. The app and the Claude connector are both free.' },
  {
    q: 'Does it connect to my bank?',
    a: 'No. It never asks for card or account numbers, and it can’t move your money.',
  },
  {
    q: 'Do I need an account?',
    a: 'No. As a guest, your data stays on your device. An account adds sync and Claude, and your entries come along.',
  },
  { q: 'Do I need Claude?', a: 'No. You can log everything in the app. Claude is a faster way to do it.' },
  {
    q: 'Who sees my spending?',
    a: 'There are no ads and no trackers, and your data is never sold. With an account, it is stored on our hosting providers\u2019 servers; Claude sees it only if you connect it.',
  },
  {
    q: 'Can I leave with my data?',
    a: 'Yes. Export it as CSV, or with an account also as Excel or PDF, or delete your account and everything in it from the app.',
  },
]

export function Answers() {
  return (
    <Band>
      <Heading>Free, with no bank login</Heading>
      <dl className="mt-[clamp(32px,4vw,56px)] grid grid-cols-[repeat(auto-fit,minmax(min(100%,320px),1fr))] gap-x-12 gap-y-9">
        {ANSWERS.map(({ q, a }) => (
          <div key={q} className="border-t border-input pt-5">
            <dt className="mb-2 text-xl leading-[1.3] font-semibold tracking-[-0.015em]">{q}</dt>
            <dd className="text-[17px] leading-normal text-muted-foreground">{a}</dd>
          </div>
        ))}
      </dl>
    </Band>
  )
}
