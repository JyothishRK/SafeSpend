import { env } from '../env.js'

const useGmail = () => Boolean(env.gmailScriptUrl && env.gmailScriptKey)
const useResend = () => Boolean(env.resendApiKey && env.mailFrom)

export const canSendMail = () => useGmail() || useResend()

/** Sends from the owner's Gmail (docs/07-RESET-MAIL.md) if that is set up, otherwise through Resend. */
export async function sendMail(to: string, subject: string, text: string) {
  if (useGmail()) await sendWithGmail(to, subject, text)
  else await sendWithResend(to, subject, text)
}

/**
 * Posts to scripts/gmail-mailer.gs, over HTTPS because free Render services block SMTP.
 * Apps Script answers 200 even when it fails, or with a sign-in page, so only `ok: true` counts.
 */
async function sendWithGmail(to: string, subject: string, text: string) {
  const res = await fetch(env.gmailScriptUrl!, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ key: env.gmailScriptKey, to, subject, text }),
    signal: AbortSignal.timeout(30_000),
  })
  const answer = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null
  if (answer?.ok !== true) {
    throw new Error(
      answer?.error
        ? `Gmail script: ${answer.error}`
        : `Gmail script gave no valid answer (status ${res.status}). Check its address and that anyone may access it`,
    )
  }
}

async function sendWithResend(to: string, subject: string, text: string) {
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.resendApiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: env.mailFrom, to: [to], subject, text }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`Mail was refused with status ${res.status}`)
}
