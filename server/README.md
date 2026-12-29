# SafeSpend API

Node.js + Express + Prisma backend for the SafeSpend expense tracker PWA.
Implements the full REST API described in [docs/02-BACKEND-DESIGN.md](../docs/02-BACKEND-DESIGN.md).

## Quick start

```bash
cd server
npm install
cp .env.example .env          # set DATABASE_URL, DIRECT_URL and a long random JWT_SECRET
npm run db:push               # create or update the PostgreSQL tables
npm run dev                   # http://localhost:4000
```

Health check: `GET /health` → `{ "status": "ok" }`

## Connect the frontend

In the project root, create `.env`:

```bash
VITE_API_URL=http://localhost:4000
```

Then run the PWA (`npm run dev` from the root). JWT auth, guest upgrade, and
background sync activate automatically — no UI changes needed.

## Scripts

| Script | Description |
|---|---|
| `npm run dev` | Start API with hot reload (tsx watch) |
| `npm run build` | Compile TypeScript to `dist/` |
| `npm run start` | Run compiled server |
| `npm run typecheck` | Type-check without emitting |
| `npm run db:push` | Push Prisma schema to the database |
| `npm run db:generate` | Regenerate Prisma client |
| `npm run db:studio` | Open Prisma Studio |

## Environment

| Variable | Default | Description |
|---|---|---|
| `DATABASE_URL` | | PostgreSQL connection string. Prisma's own parameters, such as `pgbouncer`, are ignored, and a server that is not on the same machine must accept TLS, with a certificate from Supabase or a public authority (`src/lib/database.ts`) |
| `PORT` | `4000` | HTTP listen port |
| `NODE_ENV` | `development` | `production` enables secure cookies |
| `CORS_ORIGIN` | `http://localhost:5173` | Allowed frontend origin |
| `APP_URL` | `http://localhost:5173` | Used in password-reset email links |
| `JWT_SECRET` | *(required)* | HS256 signing key for access tokens |

## API overview

Base path: `/api/v1` · JSON envelope: `{ data }` / `{ error: { code, message } }`

- **Auth** — register, login, refresh (rotating httpOnly cookie), logout, forgot/reset password, guest upgrade with local snapshot import
- **Me** — profile, password, sessions, notification settings, account deletion
- **Expenses** — CRUD with filters + cursor pagination, idempotent creates, batch outbox replay
- **Categories** — CRUD with soft delete + expense reassignment
- **Budget** — monthly upsert + history with spent/delta
- **Dashboard / Analytics** — server-computed budget summaries and charts
- **Sync** — delta pull (`GET /sync?since=`) for offline-first clients
- **Export** — CSV, Excel (.xlsx), and PDF download
- **Recurring** — CRUD for recurring rules; hourly cron materializes due expenses
- **Push** — Web Push notifications (morning digest, daily reminder, budget thresholds)

## Push notifications setup

```bash
cd server && npm run vapid:generate
# Paste VAPID_PUBLIC_KEY and VAPID_PRIVATE_KEY into server/.env
```

Enable notifications in Profile → the app subscribes via the service worker.
Cron jobs send at 8:00 (morning digest) and 20:00 (daily reminder) in each person's time zone, and hourly (threshold checks).

## Production notes

- Switch `prisma/schema.prisma` provider to `postgresql` and run migrations.
- Set up [password reset mail](../docs/07-RESET-MAIL.md) (links are only logged to the console in dev).
- Put a shared rate-limit store (Redis) behind the in-memory limiter for multi-instance deploys.
- Swap JWT to RS256 key pair if multiple services verify tokens.
