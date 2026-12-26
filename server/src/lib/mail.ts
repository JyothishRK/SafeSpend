import { env } from '../env.js'

export const canSendMail = () => Boolean(env.resendApiKey && env.mailFrom)

/** Sends through Resend's HTTP API. Set RESEND_API_KEY and MAIL_FROM. */
export async function sendMail(to: string, subject: string, text: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.mailFrom, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`Mail was refused with status ${res.status}`)
}
