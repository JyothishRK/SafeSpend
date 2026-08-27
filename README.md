# SafeSpend — Expense Tracker PWA

An offline-first, mobile-first PWA that answers one question every day:

> **"How much money can I still spend today without exceeding my monthly budget?"**

```
Daily Limit = monthly budget / days in month        (static all month)
Savings     = Σ (Daily Limit − spent that day)      (completed days; net, can go negative)
```

The daily limit is deliberately **static** — it doesn't shift as you spend.
Finish a day under the limit and the surplus lands in Savings; overspend a day
and the excess is deducted from Savings (negative savings shows in red).

## Run it

```bash
npm install
npm run dev        # http://localhost:5173 — guest mode, no backend needed
npm run build      # type-check + production build + PWA service worker
npm run preview    # serve the production build
```

### With the backend (sync + auth)

```bash
# Terminal 1 — API
cd server && npm install && cp .env.example .env && npm run db:push && npm run dev

# Terminal 2 — PWA (set VITE_API_URL in .env — see .env.example)
npm run dev
```

Or from the root: `npm run dev:server` in one terminal and `npm run dev` in another.

The app runs fully **local/guest mode** when `VITE_API_URL` is unset. Set it to
`http://localhost:4000` (or your deployed API) and JWT auth + background sync
activate without UI changes.

## Stack

React 18 · TypeScript · Vite 6 · Tailwind v4 · shadcn-style UI (Radix + CVA) ·
React Router 7 · Zustand 5 (persisted, source of truth) · Axios · Zod +
React Hook Form · Recharts · Lucide · date-fns · vite-plugin-pwa (Workbox) ·
Vitest + React Testing Library · Playwright · ESLint (with import-boundary
enforcement for the atomic-design folder layout — see docs/03).

## Testing

```bash
npm run lint       # ESLint, incl. atomic-design tier-boundary enforcement
npm run typecheck  # tsc -b --noEmit
npm run test        # Vitest unit/component tests
npm run test:e2e   # Playwright E2E — critical user flows
```

CI runs all of the above on every push/PR to `main` (`.github/workflows/ci.yml`).

## Documentation

| Doc | Contents |
|---|---|
| [docs/01-PRODUCT-PLAN.md](docs/01-PRODUCT-PLAN.md) | Information architecture, user flows, navigation, screen-by-screen UI, empty/error states, accessibility, roadmap |
| [docs/02-BACKEND-DESIGN.md](docs/02-BACKEND-DESIGN.md) | Full PostgreSQL/Prisma schema (indexes, relations), every REST endpoint with payloads, auth + refresh rotation, sync protocol |
| [docs/03-FRONTEND-ARCHITECTURE.md](docs/03-FRONTEND-ARCHITECTURE.md) | Folder structure, design system (color/type/motion), state management, PWA strategy, offline sync engine, auth flow, performance |

## What's implemented

- **Onboarding** — welcome → guest mode → budget setup
- **Today (dashboard)** — daily-safe-spend hero with over-budget state, stat
  cards, today's expenses, FAB
- **Expense CRUD** — bottom-sheet form (Zod validation: amount > 0, no future
  dates), details sheet, edit/delete with confirm
- **Categories** — 10 defaults seeded, create/edit/delete with icon + color
  picker, delete reassigns to "Others"
- **Calendar** — month grid with spend heat, highest-day 🔥, no-spend days,
  day drill-down, add-on-that-day
- **Analytics** — daily/weekly bars, 6-month trend, category donut + top
  categories, avg daily spend, utilization, month-end projection
- **Search** — text + filters (date range, category, amount range, payment)
- **Budget** — edit per month, history with saved/over deltas, auto
  carry-forward on month rollover
- **Profile** — identity, currency, light/dark/system theme, notification
  preferences, CSV export, reset data
- **Auth screens** — login/register/forgot/reset wired to the API; guest upgrade
  imports local data; activates when `VITE_API_URL` is set
- **Backend API** — Express + Prisma (SQLite dev / Postgres prod), JWT auth with
  refresh rotation, full CRUD, dashboard/analytics, delta sync, CSV export
- **Background sync** — outbox push + delta pull with LWW merge on login,
  reconnect, and tab focus
- **Push notifications** — Web Push with morning digest, daily reminder, and
  80/90/100% budget alerts (requires VAPID keys on the server)
- **Excel/PDF export** — server-side `.xlsx` and `.pdf` downloads when API mode
  is active; CSV export works offline
- **Recurring expenses** — schedule rules (daily/weekly/monthly); auto-materialize
  via server cron + local processor for guest mode
- **PWA** — installable, offline app shell, queued offline mutations (outbox),
  auto-updating service worker, app shortcut "Add expense"
