# Backend Design — Database Schema & REST API

Target stack: **Node.js (Express or Fastify) + PostgreSQL + Prisma**, JWT auth
with refresh-token rotation. All money values are stored as **integer minor
units** (paise) to avoid float drift; the API speaks minor units too.

---

## 1. Database Schema (PostgreSQL / Prisma-style)

```prisma
model User {
  id            String   @id @default(uuid())
  email         String   @unique
  passwordHash  String
  name          String
  avatarUrl     String?
  currency      String   @default("INR")      // ISO 4217, from the time zone at sign-up
  timeZone      String?                       // IANA name, reported by the browser
  theme         String   @default("system")   // system | light | dark
  isGuest       Boolean  @default(false)      // provisioned guest → upgradable
  emailVerified Boolean  @default(false)
  createdAt     DateTime @default(now())
  updatedAt     DateTime @updatedAt

  expenses             Expense[]
  categories           Category[]
  budgets              Budget[]
  refreshTokens        RefreshToken[]
  sessions             Session[]
  notificationSettings NotificationSettings?
  passwordResets       PasswordResetToken[]
}

model Category {
  id        String    @id @default(uuid())
  userId    String
  name      String
  icon      String                     // lucide icon key, e.g. "utensils"
  color     String                     // token key, e.g. "orange"
  isDefault Boolean   @default(false)  // seeded set; deletable but flagged
  sortOrder Int       @default(0)
  createdAt DateTime  @default(now())
  updatedAt DateTime  @updatedAt
  deletedAt DateTime?                  // soft delete (sync-friendly)

  user     User      @relation(fields: [userId], references: [id], onDelete: Cascade)
  expenses Expense[]

  @@unique([userId, name])
  @@index([userId, deletedAt])
}

model Expense {
  id            String    @id @default(uuid())   // client-generated UUID → offline-safe
  userId        String
  categoryId    String
  amount        BigInt                           // minor units, > 0
  title         String
  note          String?
  occurredAt    DateTime                         // user-chosen date+time (≤ now)
  paymentMethod String    @default("upi")        // cash|upi|card|netbanking|wallet|other
  merchant      String?
  location      String?
  isRecurring   Boolean   @default(false)
  recurringRuleId String?                        // future: RecurringRule model
  walletId      String?                          // future: multi-wallet
  createdAt     DateTime  @default(now())
  updatedAt     DateTime  @updatedAt             // LWW conflict resolution key
  deletedAt     DateTime?                        // soft delete

  user     User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  category Category @relation(fields: [categoryId], references: [id])

  @@index([userId, occurredAt(sort: Desc)])      // dashboard/calendar/list queries
  @@index([userId, categoryId, occurredAt])      // category analytics
  @@index([userId, updatedAt])                   // delta sync (?since=)
}

model Budget {
  id        String   @id @default(uuid())
  userId    String
  month     String                               // "2026-07" — one row per month
  amount    BigInt                               // minor units
  carryOver Int      @default(0)                 // future: rollover of leftover
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([userId, month])
  @@index([userId, month(sort: Desc)])           // budget history
}

model NotificationSettings {
  userId          String  @id
  enabled         Boolean @default(true)
  dailyReminder   Boolean @default(true)         // "no expense logged today"
  morningDigest   Boolean @default(true)         // "today's safe spend: ₹540"
  threshold80     Boolean @default(true)
  threshold90     Boolean @default(true)
  threshold100    Boolean @default(true)
  pushSubscription Json?                         // Web Push subscription blob
  updatedAt       DateTime @updatedAt

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model RefreshToken {
  id         String   @id @default(uuid())
  userId     String
  tokenHash  String   @unique                    // sha256 of opaque token
  familyId   String                              // rotation family → reuse detection
  expiresAt  DateTime                            // 30 days
  revokedAt  DateTime?
  replacedBy String?
  createdAt  DateTime @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([userId, familyId])
}

model Session {
  id         String   @id @default(uuid())
  userId     String
  deviceName String?                             // "iPhone · Safari"
  ip         String?
  userAgent  String?
  lastSeenAt DateTime @default(now())
  createdAt  DateTime @default(now())
  revokedAt  DateTime?

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@index([userId, lastSeenAt])
}

model PasswordResetToken {
  id        String   @id @default(uuid())
  userId    String
  tokenHash String   @unique
  expiresAt DateTime                             // 1 hour
  usedAt    DateTime?
  createdAt DateTime @default(now())

  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
}
```

**Design notes**

- **Client-generated UUIDs** on `Expense`/`Category` let offline clients create
  rows and sync later without ID remapping; `POST` is idempotent on `id`.
- **Soft deletes** (`deletedAt`) so delta sync can propagate deletions.
- **`updatedAt` indexes** power `GET /sync?since=` delta pulls.
- Monthly aggregates are computed with indexed queries
  (`userId, occurredAt`) — no denormalized totals until scale demands it.

---

## 2. REST API

Base: `/api/v1` · JSON · `Authorization: Bearer <accessToken>` on all routes
except `/auth/*`. Amounts in **minor units**. Timestamps ISO-8601 UTC.

### Conventions

```jsonc
// Success           // Error
{ "data": { ... } }  { "error": { "code": "VALIDATION_ERROR",
                                  "message": "Amount must be positive",
                                  "details": [{ "field": "amount", "message": "..." }] } }
```
Codes: `VALIDATION_ERROR` 400 · `UNAUTHORIZED` 401 · `FORBIDDEN` 403 ·
`NOT_FOUND` 404 · `CONFLICT` 409 · `RATE_LIMITED` 429 · `INTERNAL` 500.
Lists paginate with `?cursor=&limit=` → `{ data, meta: { nextCursor } }`.

### Auth

| Method | Path | Body → Response |
|---|---|---|
| POST | `/auth/register` | `{ name, email, password }` → `201 { user, accessToken }` + sets `refresh_token` httpOnly cookie |
| POST | `/auth/login` | `{ email, password }` → `{ user, accessToken }` + refresh cookie |
| POST | `/auth/refresh` | cookie → `{ accessToken }` + **rotated** refresh cookie; reuse of an old token revokes the whole family |
| POST | `/auth/logout` | revokes refresh family, clears cookie → `204` |
| POST | `/auth/forgot-password` | `{ email }` → `202` always (no user enumeration) |
| POST | `/auth/reset-password` | `{ token, password }` → `204` |
| POST | `/auth/guest/upgrade` | `{ name, email, password }` + local data snapshot → creates account, imports guest data → `201 { user, accessToken, imported: { expenses, categories, budgets } }` |

Access token: JWT, 15 min, `{ sub, email, isGuest }`, RS256.
Refresh: opaque 256-bit, 30 days, rotated on every use, stored hashed.

### Users / Profile

| Method | Path | Notes |
|---|---|---|
| GET | `/me` | `{ user, notificationSettings }` |
| PATCH | `/me` | `{ name?, avatarUrl?, currency?, timeZone?, theme? }` |
| PATCH | `/me/password` | `{ currentPassword, newPassword }` |
| GET | `/me/sessions` · DELETE `/me/sessions/:id` | session management |
| PUT | `/me/notifications` | full `NotificationSettings` object |
| DELETE | `/me` | account + cascade delete |

### Expenses

| Method | Path | Notes |
|---|---|---|
| GET | `/expenses` | Filters: `from, to, categoryId, paymentMethod, minAmount, maxAmount, q` (title/note/merchant search), `cursor, limit` (default 50, max 200). Sorted `occurredAt desc`. |
| POST | `/expenses` | Body includes client `id` (uuid). Replay-safe: existing id → `200` with stored row. `201 { expense }` |
| GET | `/expenses/:id` | |
| PUT | `/expenses/:id` | Full update; `updatedAt` returned for LWW |
| DELETE | `/expenses/:id` | Soft delete → `204` |
| POST | `/expenses/batch` | `{ operations: [{ op: "create"|"update"|"delete", data }] }` → per-op results; used by offline outbox replay |

```jsonc
// POST /expenses request
{ "id": "b3e1…", "amount": 12500, "title": "Lunch from McD",
  "categoryId": "…", "occurredAt": "2026-07-08T13:05:00Z",
  "paymentMethod": "upi", "note": null, "merchant": "McDonald's",
  "location": null, "isRecurring": false }
```
Validation: `amount ≥ 1`, `occurredAt ≤ now`, category must belong to user.

### Categories

| Method | Path | Notes |
|---|---|---|
| GET | `/categories` | includes `isDefault`, sorted `sortOrder` |
| POST | `/categories` | `{ id, name, icon, color }` — name unique per user |
| PUT | `/categories/:id` | |
| DELETE | `/categories/:id` | `?reassignTo=<categoryId>` (default: user's "Others"); soft delete |

### Budget

| Method | Path | Notes |
|---|---|---|
| GET | `/budget?month=2026-07` | `{ budget }` or `null` |
| PUT | `/budget` | `{ month, amount }` upsert |
| GET | `/budget/history` | `[{ month, amount, spent, delta }]` (spent computed) |

### Dashboard & Analytics (server-computed, cache 60 s)

| Method | Path | Response (shape) |
|---|---|---|
| GET | `/dashboard?date=2026-07-08` | `{ month, budget, spentMonth, spentToday, remainingBudget, remainingDays, dailySafeSpend, utilization, projectedSpend, status: "under"|"warning"|"over", todayExpenses: [...] }` |
| GET | `/analytics?from=&to=` | `{ dailyTotals: [{date,total}], weeklyTotals, monthlyTrend: [{month,total,budget}], byCategory: [{categoryId,total,share,count}], averageDailySpend, utilization, projectedSpend }` |
| GET | `/export?format=csv|xlsx|pdf&from=&to=` | file stream, `Content-Disposition: attachment` |

### Sync (offline-first client support)

| Method | Path | Notes |
|---|---|---|
| GET | `/sync?since=<iso>` | `{ expenses, categories, budgets, serverTime }` — every row (incl. soft-deleted) with `updatedAt > since` |
| POST | `/expenses/batch` | outbox replay (above) |

**Conflict policy:** last-write-wins on `updatedAt` per row; client outbox
replays before pulling, server returns authoritative rows, client reconciles.

### Rate limits & security

- `/auth/login|register|forgot`: 5/min/IP + exponential backoff.
- Argon2id password hashing; Zod validation mirrored server-side;
  Helmet + strict CORS (`credentials: true`, allow-listed origin).
- All queries scoped `WHERE userId = :sub` — no cross-tenant access path.
