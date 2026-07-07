import process from 'node:process'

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
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  appUrl: process.env.APP_URL ?? 'http://localhost:5173',
  jwtSecret: required('JWT_SECRET'),
  accessTokenTtl: '15m',
  refreshTokenTtlMs: 30 * 24 * 60 * 60 * 1000, // 30 days
  resetTokenTtlMs: 60 * 60 * 1000, // 1 hour
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY,
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY,
  vapidSubject: process.env.VAPID_SUBJECT ?? 'mailto:admin@safespend.app',
}
