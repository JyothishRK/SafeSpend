# Frontend Architecture — Design System, State, PWA & Offline Sync

Stack: React 18 + TypeScript + Vite 6 + Tailwind v4 + shadcn-style UI (Radix
primitives + CVA) + React Router 7 + Zustand 5 + TanStack Query 5 + Axios +
Zod + React Hook Form + Recharts + Lucide + date-fns + vite-plugin-pwa.

---

## 1. Folder Structure

```
src/
├── app/                    # composition root
│   ├── App.tsx             # providers (Query, Theme) + RouterProvider
│   └── routes.tsx          # route table, lazy imports, guards
├── assets/                 # static images/illustrations
├── components/
│   ├── ui/                 # shadcn-style primitives (button, card, input,
│   │                       #   label, sheet, dialog, switch, skeleton,
│   │                       #   progress, badge, textarea, segmented, toast)
│   └── shared/             # app-level composites (BottomNav, Fab, PageHeader,
│                           #   CategoryIcon, EmptyState, StatCard, AmountText,
│                           #   OfflineBanner, ConfirmDialog)
├── features/               # one folder per domain feature
│   ├── auth/               # pages + auth forms
│   ├── dashboard/          # DashboardPage, BudgetHero, TodayList
│   ├── expenses/           # ExpenseFormSheet, ExpenseDetailsSheet, ExpenseCard
│   ├── categories/         # CategoriesPage, CategoryFormSheet
│   ├── calendar/           # CalendarPage, DayPanel
│   ├── analytics/          # AnalyticsPage, chart cards, ProjectionCard
│   ├── budget/             # BudgetSheet, budget history
│   ├── search/             # SearchPage, FilterSheet
│   ├── profile/            # ProfilePage, settings rows
│   └── onboarding/         # WelcomePage, BudgetSetupPage
├── hooks/                  # useOnlineStatus, useMediaQuery, useNow, ...
├── layouts/                # AppLayout (nav shell), AuthLayout
├── lib/                    # pure logic: budget.ts (the math), money.ts,
│                           #   dates.ts, csv.ts, cn.ts
├── services/
│   ├── api/                # axios client + interceptors, typed endpoints,
│   │                       #   API DTOs mirroring docs/02
│   └── sync/               # outbox queue + replay engine
├── stores/                 # Zustand: useDataStore (expenses/categories/
│                           #   budgets), useSettingsStore, useAuthStore
├── constants/              # default categories, payment methods, colors, icons
├── types/                  # domain models (Expense, Category, Budget, ...)
└── index.css               # Tailwind v4 @theme tokens (the design system)
```

Rules: `features/*` may import from everywhere below it; `components/ui` and
`lib` import nothing app-specific; stores never import components. Pages are
lazy-loaded per route (code splitting at the feature boundary).

## 2. Design System

### Color palette (OKLCH, Tailwind v4 `@theme` tokens)

Identity: **emerald/teal** primary — money-positive, calm, encouraging (the
product tone is "coach", not "auditor"). Danger is reserved exclusively for
over-budget states so it retains meaning.

| Token | Light | Dark | Use |
|---|---|---|---|
| `background` | near-white warm gray | oklch 0.16 neutral | page |
| `card` | white | oklch 0.21 | surfaces |
| `primary` | emerald 600 | emerald 400 | actions, active nav, hero |
| `primary-foreground` | white | emerald 950 | text on primary |
| `muted / muted-foreground` | gray 100/500 | gray 800/400 | secondary text |
| `destructive` | red 600 | red 400 | over-budget, delete |
| `warning` | amber 500 | amber 400 | 80–100 % budget zone |
| `ring/border/input` | gray 200 | gray 700 | strokes |

Category accent palette: 12 named swatches (orange, blue, purple, pink, red,
amber, teal, indigo, lime, cyan, rose, slate) — each resolves to a light/dark
pair for icon chips.

### Typography

System font stack (`-apple-system, "SF Pro", Segoe UI, Roboto, Inter, ...`) —
zero network cost, native feel, offline-safe. Numbers use `font-variant-numeric:
tabular-nums` everywhere money is displayed.

Scale: display 40/44 bold (hero DSS) · title 22 semibold · section 17 semibold ·
body 15 · caption 13 muted · micro 11. Line-height 1.4 body, 1.1 display.

### Shape, depth, motion

- Radius: cards 20 px (`rounded-[1.25rem]`), sheets 24 px top, buttons 12 px,
  chips full.
- Shadows: soft ambient (`0 1px 2px / 5 %` + `0 8px 24px / 6 %`), never harsh;
  dark mode relies on surface elevation instead of shadows.
- Motion: 150–250 ms ease-out; sheet slide-up, number transitions on the hero,
  list-item fade-in; all gated by `prefers-reduced-motion`.
- Spacing: 4-px base grid; screen gutter 16 px; card padding 16–20 px.

## 3. State Management

| Concern | Owner | Persistence |
|---|---|---|
| Domain data (expenses, categories, budgets) | `useDataStore` (Zustand) | `persist` → localStorage (source of truth in local/guest mode) |
| Settings (theme, currency, name, notifications) | `useSettingsStore` | persisted |
| Auth (user, access token in memory, mode) | `useAuthStore` | user + mode persisted; access token **never** persisted |
| Server cache (remote mode) | TanStack Query | in-memory + hydrated from store |
| Ephemeral UI (open sheets, selected day) | local `useState` / router state | none |

**Repository seam:** UI calls store actions (`addExpense`, `updateExpense`,
…). Each mutation (a) applies to the local store immediately (optimistic,
instant UI) and (b) appends an operation to the **outbox**. In local/guest
mode the outbox is dormant; in API mode the sync engine drains it. Reads are
pure selectors over the store — dashboard math is derived, never stored.

All budget math lives in `lib/budget.ts` as pure functions
(`getBudgetSummary(expenses, budget, date)`), unit-testable and shared by
every screen — one implementation of the DSS formula.

## 4. Authentication Flow (client)

```
boot → useAuthStore.mode: "guest" | "authenticated" | "anonymous"
anonymous → /welcome
guest → full app, local data only, Profile shows "Create account" CTA
authenticated → axios attaches Bearer token
  401 → POST /auth/refresh (cookie) → retry once → else logout + /login
login/register success → store user + access token → drain outbox →
  GET /sync → merge into store
guest upgrade → POST /auth/guest/upgrade with local snapshot
```

`VITE_API_URL` unset ⇒ the app runs in pure local mode (current default);
set ⇒ remote mode activates. No UI code changes either way.

## 5. PWA Strategy

- **vite-plugin-pwa** (`registerType: "autoUpdate"`, Workbox `generateSW`).
- **Precache:** app shell — all built JS/CSS/HTML/icons (hashed, immutable).
- **Runtime cache:** API GETs `NetworkFirst` (3 s timeout → cache);
  images `StaleWhileRevalidate`.
- **Manifest:** standalone display, portrait, theme-colored splash, maskable
  512/192 icons, app shortcuts ("Add expense" → `/?add=1`).
- **Update flow:** new SW → toast "Update available → Refresh".
- **Install:** `beforeinstallprompt` captured → contextual "Install app" row
  in Profile (never a nag dialog).

## 6. Offline Sync Strategy

```
Mutation → store (instant) → outbox.push({ opId, entity, op, payload, ts })
online + authed → replay outbox in order via POST /expenses/batch
  (client UUIDs make creates idempotent; replay-safe on network retry)
→ on success clear ops → GET /sync?since=lastSyncAt → LWW merge (updatedAt)
'online' event / app-focus / post-login all trigger a drain attempt
```

- The **UI never blocks on the network** — offline and online are the same
  code path; sync is a background concern.
- Deletions propagate via soft-delete rows in the delta pull.
- Failure handling: per-op retry with backoff; a poisoned op (422) is parked
  and surfaced in Profile → "Sync issues" rather than blocking the queue.

## 7. Performance

- Route-level `React.lazy` (Recharts loads only on /analytics — biggest chunk).
- Derived dashboard values memoized via selector; expense lists keyed by id;
  heavy lists virtualize only past ~500 rows/screen (not needed at v1 scale;
  history is paged by day/month naturally).
- Tailwind v4 JIT + tree-shaken Lucide imports; no icon font.
- Skeletons render from persisted data instantly (localStorage hydration is
  synchronous) — effective TTI is the shell render.
