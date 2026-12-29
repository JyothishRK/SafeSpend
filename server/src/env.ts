import process from 'node:process'
import { isMaintenance } from './lib/maintenance.js'

// Load .env if present (Node ≥ 20.12). Real env vars take precedence in prod.
try {
  process.loadEnvFile()
} catch {
  /* no .env file — rely on the process environment */
}

function required(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`Missing required env var ${name}`)
  return v
}

export const env = {
  port: Number(process.env.PORT ?? 4000),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  isProd: process.env.NODE_ENV === 'production',
  /** On: the API answers without the database, and says that it will be back (docs/08-MAINTENANCE.md). */
  maintenance: isMaintenance(process.env.MAINTENANCE),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  appUrl: (process.env.APP_URL ?? 'http://localhost:5173').replace(/\/+$/, ''),
  /** Render sets RENDER on its services. Only there is Cloudflare's client address header trusted. */
  onRender: Boolean(process.env.RENDER),
  /** Public origin of this API. Render sets RENDER_EXTERNAL_URL by itself. */
  publicUrl: (
    process.env.API_PUBLIC_URL ??
    process.env.RENDER_EXTERNAL_URL ??
    `http://localhost:${process.env.PORT ?? 4000}`
  ).replace(/\/+$/, ''),
  /** Calendar of accounts from before time zones were stored, until their browser reports one. */
  timeZone: process.env.APP_TIMEZONE ?? 'Asia/Kolkata',
  /** Checked in lib/prisma.ts, so that tests without a database can load the rest. */
  databaseUrl: process.env.DATABASE_URL,
  jwtSecret: required('JWT_SECRET'),
  refreshTokenTtlMs: 30 * 24 * 60 * 60 * 1000, // 30 days
  resetTokenTtlMs: 60 * 60 * 1000, // 1 hour
  /** Mail for password resets (lib/mail.ts): the owner's Gmail, or Resend. */
  gmailScriptUrl: process.env.GMAIL_SCRIPT_URL,
  gmailScriptKey: process.env.GMAIL_SCRIPT_KEY,
  resendApiKey: process.env.RESEND_API_KEY,
  mailFrom: process.env.MAIL_FROM,
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY,
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY,
  vapidSubject: process.env.VAPID_SUBJECT ?? 'mailto:admin@safespend.app',
}
